import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  type DeepReadKind,
  findArrivalRead,
  findDoneDeepRead,
  findPostingRead,
  hasDoneDeepRead,
  insertDeepRead,
  type NewDeepRead,
  queueDeepReadForPassedPosting,
} from "../deep-read-queries.ts";
import {
  findKnockoutCheck,
  insertKnockoutCheck,
} from "../knockout-check-queries.ts";
import {
  findReadComparison,
  insertReadComparison,
} from "../read-comparison-queries.ts";
import { listSavedJobs } from "../saved-job-queries.ts";
import { rowsOf, SAVED_AT, saveNew, VIEWED_AT } from "./saved-job-state.ts";

type UnfinishedState = "failed" | "over_budget" | "too_short";

const HASH = "a-hash";

let database: Database;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = saveNew(database, "read").posting_id;
  database.exec("DELETE FROM task");
});

afterEach(() => {
  database.close();
});

function commonOf(kind: DeepReadKind) {
  return {
    postingId,
    kind,
    model: "a-model",
    skillListVersion: 1,
    textHash: HASH,
    createdAt: SAVED_AT,
  };
}

// A done read with one technology, named after what it is, and its check.
function addDone(kind: DeepReadKind, name: string, textHash = HASH) {
  const id = insertDeepRead(database, {
    ...commonOf(kind),
    textHash,
    state: "done",
    isAiFocused: false,
    knockouts: [
      { kind: "other", asked: name, minimumYears: null, quote: "A line." },
    ],
    instructions: [],
    asks: [
      {
        name,
        isOther: false,
        kind: "technology",
        label: "required",
        quotes: ["A line."],
      },
    ],
  });
  insertKnockoutCheck(database, {
    postingId,
    kind,
    textHash,
    createdAt: SAVED_AT,
    kinds: kind === "save" ? ["degree"] : ["years"],
    settled: [],
  });
  return id;
}

function addUnfinished(kind: DeepReadKind, state: UnfinishedState): void {
  const read: NewDeepRead =
    state === "failed"
      ? { ...commonOf(kind), state, lastError: "Why." }
      : { ...commonOf(kind), state };
  insertDeepRead(database, read);
}

function askedNames(): string[] | undefined {
  return findPostingRead(database, postingId)?.asks.map(({ name }) => name);
}

function cardRead() {
  return listSavedJobs(database, "saved", { limit: 10 })[0].posting_read;
}

const SAVE_READ_CARD = {
  knockouts: [{ kind: "other", asked: "Opus" }],
  technologies: [{ name: "Opus", label: "required" }],
  check: { kinds: ["degree"], settled: [] },
};

describe("the read in use, with a done save read", () => {
  test("is the save read, with its own check", () => {
    addDone("arrival", "Haiku");
    addDone("save", "Opus");

    expect(findPostingRead(database, postingId)?.latest).toMatchObject({
      kind: "save",
      state: "done",
    });
    expect(askedNames()).toEqual(["Opus"]);
    expect(cardRead()).toMatchObject(SAVE_READ_CARD);
  });

  test("is still the save read when a newer arrival read is there", () => {
    addDone("save", "Opus");
    addDone("arrival", "Haiku");
    addUnfinished("arrival", "failed");

    expect(askedNames()).toEqual(["Opus"]);
    expect(cardRead()).toMatchObject(SAVE_READ_CARD);
  });

  test("is not a save read of another text than the owner's", () => {
    database
      .prepare(
        `INSERT INTO owner_listing
           (posting_id, read_status, description, text_hash, updated_at)
         VALUES (?, 'typed', 'Typed.', ?, ?)`,
      )
      .run(postingId, HASH, SAVED_AT);
    addDone("save", "Opus", "an-older-hash");
    addDone("arrival", "Haiku");

    expect(askedNames()).toEqual(["Haiku"]);
    expect(
      findDoneDeepRead(database, postingId, "an-older-hash", "save"),
    ).toBeUndefined();
  });
});

describe.each(["failed", "over_budget", "too_short"] as const)(
  "the read in use, with a %s save read",
  (state) => {
    test("is the done first read, with that read's check", () => {
      addDone("arrival", "Haiku");
      addUnfinished("arrival", "over_budget");
      addUnfinished("save", state);

      expect(askedNames()).toEqual(["Haiku"]);
      expect(cardRead()).toMatchObject({
        technologies: [{ name: "Haiku", label: "required" }],
        check: { kinds: ["years"], settled: [] },
      });
    });

    test("is the newest arrival row when none is done", () => {
      addUnfinished("arrival", "too_short");
      addUnfinished("arrival", "failed");
      addUnfinished("save", state);

      expect(findPostingRead(database, postingId)?.latest).toMatchObject({
        kind: "arrival",
        state: "failed",
      });
      expect(cardRead()).toBeUndefined();
    });

    test("is none when the posting has no first read", () => {
      addUnfinished("save", state);

      expect(findPostingRead(database, postingId)).toBeUndefined();
      expect(cardRead()).toBeUndefined();
    });
  },
);

describe("the queries that look at one kind of read", () => {
  test("tell a done read of one kind from one of the other", () => {
    addDone("save", "Opus");

    expect(hasDoneDeepRead(database, postingId, HASH, "save")).toBe(true);
    expect(hasDoneDeepRead(database, postingId, HASH, "arrival")).toBe(false);
    expect(findDoneDeepRead(database, postingId, HASH, "arrival")).toBe(
      undefined,
    );
    expect(findArrivalRead(database, postingId)).toBeUndefined();
    expect(findKnockoutCheck(database, postingId, HASH)).toBeUndefined();
    expect(findKnockoutCheck(database, postingId, HASH, "save")?.kind).toBe(
      "save",
    );
  });

  test("queue the first read although the save read is there", () => {
    addDone("save", "Opus");

    expect(queueDeepReadForPassedPosting(database, postingId, VIEWED_AT)).toBe(
      true,
    );

    expect(rowsOf(database, "task")).toMatchObject([
      { kind: "sort_by_profile_filters" },
      { kind: "deep_read_posting" },
    ]);
  });
});

describe("insertDeepRead, of a save read", () => {
  test("keeps the three facts, and returns no id for a second done one", () => {
    const read: NewDeepRead = {
      ...commonOf("save"),
      state: "done",
      isAiFocused: false,
      knockouts: [],
      instructions: [],
      asks: [],
      frameworkLead: "vue",
      jobGroup: "full_stack",
      cleanTitle: "Staff Engineer",
    };

    const id = insertDeepRead(database, read);

    expect(insertDeepRead(database, read)).toBeUndefined();
    expect(findPostingRead(database, postingId)?.latest).toMatchObject({
      id,
      framework_lead: "vue",
      job_group: "full_stack",
      clean_title: "Staff Engineer",
    });
  });
});

describe("the read comparison queries", () => {
  test("store a comparison and find it by the save read", () => {
    const earlierReadId = Number(addDone("arrival", "Haiku"));
    const deepReadId = Number(addDone("save", "Opus"));

    insertReadComparison(database, {
      deepReadId,
      earlierReadId,
      mustHaveCount: 3,
      missedMustHaves: 2,
      missedKnockouts: 1,
      createdAt: SAVED_AT,
    });

    expect(findReadComparison(database, deepReadId)).toEqual({
      id: 1,
      deep_read_id: deepReadId,
      earlier_read_id: earlierReadId,
      must_have_count: 3,
      missed_must_haves: 2,
      missed_knockouts: 1,
      created_at: SAVED_AT,
    });
    expect(findReadComparison(database, earlierReadId)).toBeUndefined();
  });
});
