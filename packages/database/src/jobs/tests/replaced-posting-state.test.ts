import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { completeTask, claimDueTask } from "../../mail/task-queries.ts";
import {
  findPostingRead,
  insertDeepRead,
  postingTextHash,
  queueDeepReadOnRequest,
} from "../deep-read-queries.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import { isScoreOutdated } from "../owner-text-rules.ts";
import { listFeedPostings } from "../posting-queries.ts";
import {
  findLatestScore,
  queueScoreAfterRead,
  queueScoreOnRequest,
  queueScoresForUnscoredPostings,
  replaceScore,
} from "../score-queries.ts";
import { queueStuckPostings } from "../stuck-posting-queries.ts";
import { countUnverifiedPostings } from "../unverified-posting-queries.ts";
import {
  addNeverRead,
  addPassed,
  addProfile,
  addScore,
  replace,
  REPLACED_AT,
  tasksOf,
  TYPED_TEXT,
} from "./replaced-state.ts";
import { rowsOf, SAVED_AT, VIEWED_AT } from "./saved-job-state.ts";

const PAGE = { sort: "date", limit: 20 } as const;
// Past the posting's 48 hours.
const WEEK_LATER = new Date("2026-12-17T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function card(postingId: number, feed: "new" | "low" = "new") {
  return listFeedPostings(database, feed, VIEWED_AT, PAGE).postings.find(
    (posting) => posting.id === postingId,
  );
}

function addOldRead(postingId: number, state: "done" | "too_short"): void {
  const base = {
    postingId,
    textHash: postingTextHash("The old text."),
    model: "claude-haiku-5-5",
    skillListVersion: 1,
    createdAt: SAVED_AT,
  };
  insertDeepRead(
    database,
    state === "done"
      ? {
          ...base,
          state,
          isAiFocused: false,
          asks: [
            {
              name: "COBOL",
              isOther: true,
              kind: "technology",
              label: "critical",
              quotes: ["COBOL is required."],
            },
          ],
          knockouts: [],
          instructions: [],
        }
      : { ...base, state },
  );
}

function runFilter(): void {
  const task = claimDueTask(database, REPLACED_AT, ["filter_posting"]);
  if (task === undefined) {
    throw new Error("no filter task");
  }
  completeTask(database, task, REPLACED_AT);
}

describe("an old read and score of a replaced job", () => {
  test("are on no card and no page from the save", () => {
    const id = addPassed(database);
    addScore(database, id, addProfile(database));
    addOldRead(id, "done");
    expect(card(id)).toBeUndefined();
    expect(card(id, "low")?.worth_applying).toBe(42);
    expect(card(id, "low")?.posting_read?.technologies).toHaveLength(1);

    replace(database, id);

    expect(card(id, "low")).toBeUndefined();
    expect(card(id)).toMatchObject({
      worth_applying: null,
      summary: null,
      score_task_status: "queued",
    });
    expect(card(id)?.posting_read).toBeUndefined();
    expect(findPostingRead(database, id)).toBeUndefined();
    expect(findJobDetails(database, id)).toMatchObject({
      worth_applying: null,
      summary: null,
      reasons: null,
    });
  });

  test("lose the mark for too little text at once", () => {
    const id = addPassed(database);
    addOldRead(id, "too_short");
    expect(card(id)?.posting_read?.isTooShort).toBe(true);
    replace(database, id);
    expect(card(id)?.posting_read).toBeUndefined();
  });

  test("the score stays outdated until it is written over, in one row", () => {
    const id = addPassed(database);
    const profileId = addProfile(database);
    addScore(database, id, profileId);
    expect(isScoreOutdated(database, id)).toBe(false);
    replace(database, id);
    expect(isScoreOutdated(database, id)).toBe(true);
    replaceScore(database, {
      postingId: id,
      profileVersionId: profileId,
      canDo: 90,
      wantIt: 91,
      worthApplying: 92,
      reasons: { canDo: "d", wantIt: "e", worthApplying: "f" },
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: REPLACED_AT.toISOString(),
    });
    expect(rowsOf(database, "score")).toHaveLength(1);
    expect(findLatestScore(database, id)).toMatchObject({
      worth_applying: 92,
      summary: null,
    });
    expect(isScoreOutdated(database, id)).toBe(false);
    expect(card(id)?.worth_applying).toBe(92);
  });

  test("a score made while the owner saved is not shown", () => {
    const id = addPassed(database);
    replace(database, id);
    addScore(database, id, addProfile(database), SAVED_AT);
    expect(isScoreOutdated(database, id)).toBe(true);
    expect(card(id)?.worth_applying).toBeNull();
  });
});

describe("queueing the score of a replaced job", () => {
  function replacedWithOldScore(): number {
    const id = addPassed(database);
    addScore(database, id, addProfile(database));
    replace(database, id);
    database.exec("DELETE FROM task");
    return id;
  }

  test("queues it after the read, past 48 hours and an earlier score task", () => {
    const id = replacedWithOldScore();
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, run_after, created_at, finished_at)
         VALUES ('score_posting', ?, 'done', ?, ?, ?)`,
      )
      .run(JSON.stringify({ postingId: id }), SAVED_AT, SAVED_AT, SAVED_AT);
    expect(
      queueScoreAfterRead(database, id, WEEK_LATER, { isBudgetIgnored: true }),
    ).toBe(true);
    expect(tasksOf(database).at(-1)).toMatchObject({
      kind: "score_posting",
      status: "queued",
      payload: { postingId: id, ignoreBudget: true },
    });
  });

  test("moves a queued score task to now and past the budget, and adds no second", () => {
    const id = replacedWithOldScore();
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, run_after, created_at)
         VALUES ('score_posting', ?, 'queued', '2027-01-01T00:00:00.000Z', ?)`,
      )
      .run(JSON.stringify({ postingId: id }), SAVED_AT);
    queueScoreAfterRead(database, id, REPLACED_AT, { isBudgetIgnored: true });
    expect(tasksOf(database)).toEqual([
      {
        kind: "score_posting",
        status: "queued",
        payload: { postingId: id, ignoreBudget: true },
        runAfter: REPLACED_AT.toISOString(),
      },
    ]);
  });

  test("queues nothing once the score is of the new text", () => {
    const id = addPassed(database);
    const profileId = addProfile(database);
    replace(database, id);
    database.exec("DELETE FROM task");
    addScore(database, id, profileId, REPLACED_AT.toISOString());
    expect(
      queueScoreAfterRead(database, id, REPLACED_AT, {
        isBudgetIgnored: true,
      }),
    ).toBe(false);
    expect(queueScoreOnRequest(database, id, REPLACED_AT)).toBe(false);
  });

  test("lets the owner ask for a score when the only one is outdated", () => {
    const id = replacedWithOldScore();
    expect(queueScoreOnRequest(database, id, REPLACED_AT)).toBe(true);
  });

  test("takes a replaced job that passed, its listing never read, into the first profile's scores", () => {
    const id = addNeverRead(database);
    replace(database, id);
    runFilter();
    insertFilterVerdict(database, {
      postingId: id,
      profileVersionId: undefined,
      rule: "location",
      outcome: "pass",
      reason: "Passes.",
      createdAt: SAVED_AT,
    });
    database.exec("UPDATE task SET status = 'done'");
    addProfile(database);
    queueScoresForUnscoredPostings(database, VIEWED_AT);
    expect(tasksOf(database).at(-1)).toMatchObject({
      kind: "score_posting",
      payload: { postingId: id },
    });
  });
});

describe("the state of a replaced job", () => {
  function status(postingId: number) {
    return findJobDetails(database, postingId)?.score_task_status;
  }

  function addTask(
    kind: string,
    postingId: number,
    state: string,
    finishedAt: string | null = null,
  ): void {
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, run_after, created_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        kind,
        JSON.stringify({ postingId }),
        state,
        SAVED_AT,
        SAVED_AT,
        finishedAt,
      );
  }

  test.each(["filter_posting", "deep_read_posting", "score_posting"])(
    "says queued while a %s task is open",
    (kind) => {
      const id = addPassed(database);
      replace(database, id);
      database.exec("DELETE FROM task");
      addTask(kind, id, "running");
      expect(status(id)).toBe("queued");
    },
  );

  test("leaves out an open listing read and a score task that ended before the save", () => {
    const id = addPassed(database);
    replace(database, id);
    database.exec("DELETE FROM task");
    addTask("read_listing", id, "queued");
    addTask("score_posting", id, "failed", SAVED_AT);
    expect(status(id)).toBeNull();
  });

  test("says how the score task since the save ended", () => {
    const id = addPassed(database);
    replace(database, id);
    database.exec("DELETE FROM task");
    addTask("score_posting", id, "failed", REPLACED_AT.toISOString());
    expect(status(id)).toBe("failed");
  });

  test("lets Retry queue the read of a job whose listing was never read", () => {
    const id = addNeverRead(database);
    replace(database, id);
    database.exec("DELETE FROM task");
    expect(queueDeepReadOnRequest(database, id, REPLACED_AT)).toBe(true);
  });

  test("leaves Unverified at once", () => {
    const id = addNeverRead(database);
    expect(countUnverifiedPostings(database, VIEWED_AT)).toBe(1);
    replace(database, id);
    expect(countUnverifiedPostings(database, VIEWED_AT)).toBe(0);
    expect(card(id)).toBeUndefined();
    expect(findPostingRead(database, id)).toBeUndefined();
    expect(findJobDetails(database, id)?.description).toBe(TYPED_TEXT);
  });
});

describe("a worker that stopped between the save and the filter", () => {
  test("queues the filter past the budget, and no listing read, when it starts again", () => {
    const id = addNeverRead(database);
    database
      .prepare("UPDATE listing SET read_status = 'waiting', last_error = NULL")
      .run();
    replace(database, id);
    database.exec("DELETE FROM task");
    expect(queueStuckPostings(database, REPLACED_AT)).toBe(1);
    expect(tasksOf(database)).toEqual([
      {
        kind: "filter_posting",
        status: "queued",
        payload: { postingId: id, ignoreBudget: true },
        runAfter: REPLACED_AT.toISOString(),
      },
    ]);
    expect(queueStuckPostings(database, REPLACED_AT)).toBe(0);
  });
});
