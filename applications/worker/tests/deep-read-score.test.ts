import type { Database } from "@job-finder/database/database-connection";
import {
  findPostingRead,
  queueDeepReadOnRequest,
} from "@job-finder/database/deep-read-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  createFakeClaudeClient,
  fakePostingRead,
} from "@job-finder/anthropic-client/fake-claude-client";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";
import { minutesAfter, minutesBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createDeepReadPosting,
  failDeepReadPosting,
} from "../deep-read-posting-handler.ts";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { createScorePosting } from "../score-posting-handler.ts";
import { runTick } from "../tick.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
  spend,
} from "./listing-state.ts";

// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
const DESCRIPTION = [
  "About the team",
  "- Build new editor features in React with TypeScript.",
].join("\n");
// Padded past the shortest text that is read.
const READABLE = DESCRIPTION.padEnd(
  SHORTEST_READABLE_DESCRIPTION,
  "\nThe team writes things down.",
);
const ANSWER = fakePostingRead(`Company: Harbor & Finch\n\n${READABLE}`);
const UNUSABLE = claudeAnswer({ ...ANSWER, asks: [] });
const UNREACHABLE = new Error("The service could not be reached.");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  });
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

// Read, and put through the filter, which passes it.
async function addPassedPosting(description = READABLE): Promise<number> {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description,
      industry: undefined,
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  await createFilterPosting({
    createTypeSafeClient: createFakeTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  })(database, NOW, { postingId });
  database
    .prepare(
      "DELETE FROM task WHERE kind IN ('read_listing', 'filter_posting')",
    )
    .run();
  return postingId;
}

function readHandler(
  claude: ReturnType<typeof claudeStub>,
  createTypeSafeClient: TypeSafeClientFactory = createFakeTypeSafeClient,
) {
  return createDeepReadPosting({
    createClaudeClient: claude.createClaudeClient,
    createTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

// The mail check each tick schedules is cleared first, so it never takes the
// tick from the read task. No score handler is given, so its task waits.
function tickRead(
  claude: ReturnType<typeof claudeStub>,
  minutes: number,
  createTypeSafeClient?: TypeSafeClientFactory,
) {
  database.prepare("DELETE FROM task WHERE kind = 'poll_mail'").run();
  return runTick(
    database,
    minutesAfter(NOW, minutes),
    { deep_read_posting: readHandler(claude, createTypeSafeClient) },
    { deep_read_posting: failDeepReadPosting },
  );
}

function runScore(postingId: number): Promise<void> {
  return createScorePosting({
    createClaudeClient: createFakeClaudeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  })(database, NOW, { postingId });
}

function taskPayloads(kind: string): unknown[] {
  return database
    .prepare("SELECT payload FROM task WHERE kind = ? ORDER BY id")
    .all(kind)
    .map((row): unknown => JSON.parse(String(row.payload)));
}

function scoreTasks(): unknown[] {
  return taskPayloads("score_posting");
}

function shownScore() {
  return listFeedPostings(database, "new", NOW, { limit: 10 }).postings.map(
    (row) => ({
      id: row.id,
      canDo: row.can_do,
      wantIt: row.want_it,
      worthApplying: row.worth_applying,
    }),
  );
}

function stateOfRead(postingId: number): string | undefined {
  return findPostingRead(database, postingId)?.latest.state;
}

function stopWorkerForTheThirdTime(): void {
  database
    .prepare(
      `UPDATE task SET status = 'running', attempts = 3, locked_until = ?
        WHERE kind = 'deep_read_posting'`,
    )
    .run(minutesBefore(NOW, 1).toISOString());
}

describe("the score, queued however the read ends", () => {
  test.each([
    ["done", READABLE, claudeAnswer(ANSWER), 0],
    ["failed", READABLE, UNUSABLE, 0],
    ["over_budget", READABLE, claudeAnswer(ANSWER), ALLOWANCE_MICRODOLLARS],
    ["too_short", DESCRIPTION, claudeAnswer(ANSWER), 0],
  ])(
    "gives a passed posting a read task and no score task, then one score task when the read ends %s",
    async (state, description, answer, spent) => {
      const postingId = await addPassedPosting(description);
      expect(taskPayloads("deep_read_posting")).toEqual([{ postingId }]);
      expect(scoreTasks()).toEqual([]);
      if (spent > 0) {
        spend(database, spent);
      }
      const claude = claudeStub(answer);

      expect(await tickRead(claude, 0)).toBe("done");
      await readHandler(claudeStub(answer))(database, NOW, { postingId });

      expect(stateOfRead(postingId)).toBe(state);
      expect(scoreTasks()).toEqual([{ postingId }]);
    },
  );

  test("queues the score of a done read only after the knockout check is saved", async () => {
    await addPassedPosting();
    const tasksAtTheCheck: number[] = [];

    await tickRead(claudeStub(claudeAnswer(ANSWER)), 0, (context) => {
      tasksAtTheCheck.push(scoreTasks().length);
      return createFakeTypeSafeClient(context);
    });

    expect(tasksAtTheCheck).toEqual([0]);
    expect(database.prepare("SELECT * FROM knockout_check").all()).toHaveLength(
      1,
    );
    expect(scoreTasks()).toHaveLength(1);
  });

  test("queues the score when the check cannot run over the budget", async () => {
    const postingId = await addPassedPosting();
    // The read's own call takes the last of the allowance.
    spend(database, ALLOWANCE_MICRODOLLARS - 1);

    await tickRead(claudeStub(claudeAnswer(ANSWER)), 0);

    expect(database.prepare("SELECT * FROM knockout_check").all()).toEqual([]);
    expect(scoreTasks()).toEqual([{ postingId }]);
  });

  test("makes up the score task of a run that saved a done read and stopped", async () => {
    const postingId = await addPassedPosting();
    await readHandler(claudeStub(claudeAnswer(ANSWER)))(database, NOW, {
      postingId,
    });
    database.prepare("DELETE FROM task WHERE kind = 'score_posting'").run();
    const claude = claudeStub();

    await readHandler(claude)(database, NOW, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(scoreTasks()).toEqual([{ postingId }]);
  });

  test("saves a read with nothing to check and the score task together or not at all", async () => {
    const postingId = await addPassedPosting(DESCRIPTION);
    database.exec(
      `CREATE TRIGGER refuse_score BEFORE INSERT ON task
        WHEN NEW.kind = 'score_posting'
        BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    );

    await expect(
      readHandler(claudeStub())(database, NOW, { postingId }),
    ).rejects.toThrow("refused");

    expect(stateOfRead(postingId)).toBeUndefined();
  });

  test("passes the read task's ignoreBudget on to the score task", async () => {
    const postingId = await addPassedPosting();

    await readHandler(claudeStub(claudeAnswer(ANSWER)))(database, NOW, {
      postingId,
      ignoreBudget: true,
    });

    expect(scoreTasks()).toEqual([{ postingId, ignoreBudget: true }]);
  });
});

describe("the score, after the read's last failure", () => {
  test("is queued once when the read task fails for good, and the card then shows it", async () => {
    const postingId = await addPassedPosting();
    const claude = claudeStub(UNREACHABLE, UNREACHABLE, UNREACHABLE);

    expect(await tickRead(claude, 0)).toBe("failed");
    expect(await tickRead(claude, 1)).toBe("failed");
    expect(scoreTasks()).toEqual([]);
    expect(await tickRead(claude, 2)).toBe("failed");

    expect(stateOfRead(postingId)).toBe("failed");
    expect(scoreTasks()).toEqual([{ postingId }]);
    await runScore(postingId);
    expect(shownScore()).toEqual([
      { id: postingId, canDo: 91, wantIt: 86, worthApplying: 88 },
    ]);
  });

  test("is queued once when the worker stopped during every try, and the card then shows it", async () => {
    const postingId = await addPassedPosting();
    stopWorkerForTheThirdTime();
    const claude = claudeStub();

    await tickRead(claude, 0);
    await tickRead(claude, 1);

    expect(claude.create).not.toHaveBeenCalled();
    expect(scoreTasks()).toEqual([{ postingId }]);
    await runScore(postingId);
    expect(shownScore()).toMatchObject([{ id: postingId, worthApplying: 88 }]);
  });

  test("is queued when only the check of a done read failed for good, with the task's ignoreBudget", async () => {
    const postingId = await addPassedPosting();
    database
      .prepare("UPDATE task SET payload = ? WHERE kind = 'deep_read_posting'")
      .run(JSON.stringify({ postingId, ignoreBudget: true }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const claude = claudeStub(claudeAnswer(ANSWER));
    const unreachable: TypeSafeClientFactory = () => {
      throw UNREACHABLE;
    };

    for (const minutes of [0, 1, 2]) {
      expect(await tickRead(claude, minutes, unreachable)).toBe("failed");
    }

    expect(stateOfRead(postingId)).toBe("done");
    expect(scoreTasks()).toEqual([{ postingId, ignoreBudget: true }]);
  });
});

describe("a Retry of a failed read", () => {
  test("adds no score task on a posting that has its score", async () => {
    const postingId = await addPassedPosting();
    await tickRead(claudeStub(UNUSABLE), 0);
    await runScore(postingId);
    database
      .prepare("UPDATE task SET status = 'done' WHERE kind = 'score_posting'")
      .run();
    expect(queueDeepReadOnRequest(database, postingId, NOW)).toBe(true);

    expect(await tickRead(claudeStub(claudeAnswer(ANSWER)), 1)).toBe("done");

    expect(stateOfRead(postingId)).toBe("done");
    expect(scoreTasks()).toEqual([{ postingId }]);
    expect(database.prepare("SELECT * FROM score").all()).toHaveLength(1);
  });
});
