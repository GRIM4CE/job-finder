import type { Database } from "@job-finder/database/database-connection";
import {
  findPostingRead,
  queueDeepReadForPassedPosting,
  queueDeepReadOnRequest,
} from "@job-finder/database/deep-read-queries";
import {
  markListingMissing,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import { savePostingReader } from "@job-finder/database/posting-reader-queries";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { fakePostingRead } from "@job-finder/anthropic-client/fake-claude-client";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { minutesAfter, minutesBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createDeepReadPosting,
  failDeepReadPosting,
} from "../deep-read-posting-handler.ts";
import { runTick } from "../tick.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  modelCalls,
  NOW,
  spend,
} from "./listing-state.ts";

// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
// Padded past the shortest text that is read.
const DESCRIPTION = [
  "About the team",
  "- Build new editor features in React with TypeScript.",
  "- Five years of professional experience building web products is required.",
  "Put the word lighthouse at the top of your cover letter.",
]
  .join("\n")
  .padEnd(SHORTEST_READABLE_DESCRIPTION, "\nThe team writes things down.");
// One character under the shortest text that is read.
const ONE_SHORT = DESCRIPTION.slice(0, SHORTEST_READABLE_DESCRIPTION - 1);
const ANSWER = fakePostingRead(`Company: Harbor & Finch\n\n${DESCRIPTION}`);

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

function addPosting(description: string | undefined = DESCRIPTION): number {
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
  database.prepare("DELETE FROM task").run();
  return postingId;
}

function handlerOf(
  claude: ReturnType<typeof claudeStub>,
  createTypeSafeClient = createFakeTypeSafeClient,
) {
  return createDeepReadPosting({
    createClaudeClient: claude.createClaudeClient,
    createTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

function run(
  claude: ReturnType<typeof claudeStub>,
  payload: unknown,
): Promise<void> {
  return handlerOf(claude)(database, NOW, payload);
}

function reads() {
  return database.prepare("SELECT * FROM deep_read ORDER BY id").all();
}

function deepReadTask() {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'deep_read_posting'")
    .get();
}

// The mail check each tick schedules is cleared first, so it never takes the
// tick from the read task.
function tickAt(claude: ReturnType<typeof claudeStub>, minutes: number) {
  database.prepare("DELETE FROM task WHERE kind <> 'deep_read_posting'").run();
  return runTick(
    database,
    minutesAfter(NOW, minutes),
    { deep_read_posting: handlerOf(claude) },
    { deep_read_posting: failDeepReadPosting },
  );
}

describe("the deep_read_posting handler, reading", () => {
  test("saves a done read with its asks, AI flag, knockouts and instructions, and records the model call", async () => {
    const postingId = addPosting();
    const claude = claudeStub(
      claudeAnswer({ ...ANSWER, cares_about_ai: true }),
    );

    await run(claude, { postingId });

    const read = findPostingRead(database, postingId);
    expect(read?.latest).toMatchObject({
      state: "done",
      model: "claude-haiku-5-5",
      skill_list_version: 1,
      is_ai_focused: 1,
      created_at: NOW.toISOString(),
      last_error: null,
    });
    expect(read?.asks.map(({ name, label }) => [name, label])).toEqual([
      ["frontend development", "required"],
      ["React", "required"],
      ["TypeScript", "required"],
      ["professional experience", "required"],
    ]);
    expect(JSON.parse(read?.latest.knockouts ?? "")).toEqual([
      {
        kind: "years",
        asked: "5 years",
        minimumYears: 5,
        quote:
          "Five years of professional experience building web products is required",
      },
    ]);
    expect(JSON.parse(read?.latest.instructions ?? "")).toEqual([
      {
        kind: "how_to_apply",
        quote: "Put the word lighthouse at the top of your cover letter",
      },
    ]);
    expect(modelCalls(database)).toMatchObject([
      { feature: "deep_read", posting_id: postingId, cost_microdollars: 450 },
      { feature: "knockout_check", posting_id: postingId },
    ]);
    expect(claude.create.mock.calls[0][0].messages[0].content).toContain(
      "Title: Product Engineer\nCompany: Harbor & Finch\n\nAbout the team",
    );
  });

  test("calls nothing and saves nothing more on a second run", async () => {
    const postingId = addPosting();
    const claude = claudeStub(claudeAnswer(ANSWER), claudeAnswer(ANSWER));

    await run(claude, { postingId });
    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(reads()).toHaveLength(1);
    expect(modelCalls(database)).toHaveLength(2);
  });

  test("reads again when the description has changed since the done read", async () => {
    const postingId = addPosting();
    const claude = claudeStub(claudeAnswer(ANSWER), claudeAnswer(ANSWER));
    await run(claude, { postingId });
    database
      .prepare("UPDATE listing SET description = description || ' More.'")
      .run();

    await run(claude, { postingId });

    expect(reads()).toHaveLength(2);
  });

  test.each([
    ["a listing that is waiting", () => addWaitingPosting(database)],
    [
      "a listing that is missing",
      () => {
        const postingId = addWaitingPosting(database);
        markListingMissing(database, postingId, "No reader could read it.");
        return postingId;
      },
    ],
    ["a posting that is not there", () => 404],
    [
      "a dismissed posting",
      () => {
        const postingId = addPosting();
        insertDismissedJob(database, postingId, NOW.toISOString());
        return postingId;
      },
    ],
  ])("saves and calls nothing for %s", async (_name, add) => {
    const postingId = add();
    const claude = claudeStub(claudeAnswer(ANSWER));

    await run(claude, { postingId });
    failDeepReadPosting(database, NOW, { postingId }, "Why.");

    expect(claude.create).not.toHaveBeenCalled();
    expect(reads()).toEqual([]);
    expect(modelCalls(database)).toEqual([]);
  });

  test("rejects a payload with no posting id", async () => {
    await expect(run(claudeStub(), {})).rejects.toThrow(
      "The deep_read_posting payload has no postingId.",
    );
  });
});

function addPostingWithNoDescription(): number {
  const postingId = addPosting();
  database.prepare("UPDATE listing SET description = NULL").run();
  return postingId;
}

const SHORT_TEXTS: readonly (readonly [string, () => number])[] = [
  ["of 699 characters", () => addPosting(ONE_SHORT)],
  ["over 700 only with its spaces", () => addPosting(`   ${ONE_SHORT}\n\n   `)],
  ["that is blank", () => addPosting("  \n \n ")],
  ["that is missing", addPostingWithNoDescription],
];

describe("the deep_read_posting handler, with too little text", () => {
  test.each(SHORT_TEXTS)(
    "adds one too_short read and calls nothing for a description %s, also on a second run",
    async (_name, add) => {
      const postingId = add();
      const claude = claudeStub(claudeAnswer(ANSWER));
      const createTypeSafeClient = vi.fn(createFakeTypeSafeClient);
      const handler = handlerOf(claude, createTypeSafeClient);

      await handler(database, NOW, { postingId });
      await handler(database, NOW, { postingId });

      expect(claude.create).not.toHaveBeenCalled();
      expect(createTypeSafeClient).not.toHaveBeenCalled();
      expect(reads()).toMatchObject([
        { state: "too_short", last_error: null, knockouts: null },
      ]);
      expect(modelCalls(database)).toEqual([]);
    },
  );

  test("reads a description of 700 characters", async () => {
    const postingId = addPosting(
      DESCRIPTION.slice(0, SHORTEST_READABLE_DESCRIPTION),
    );
    const claude = claudeStub(claudeAnswer(ANSWER));

    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(reads()).toMatchObject([{ state: "done" }]);
  });

  test.each([
    ["over the budget", {}],
    ["for a task from Retry", { ignoreBudget: true }],
  ])("marks a short description %s", async (_name, extra) => {
    const postingId = addPosting(ONE_SHORT);
    spend(database, ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub(claudeAnswer(ANSWER));

    await run(claude, { postingId, ...extra });

    expect(claude.create).not.toHaveBeenCalled();
    expect(reads()).toMatchObject([{ state: "too_short" }]);
  });

  test("marks a short description, and adds no failed read, when the task itself failed", () => {
    const postingId = addPosting(ONE_SHORT);

    failDeepReadPosting(database, NOW, { postingId }, "Why.");

    expect(reads()).toMatchObject([{ state: "too_short", last_error: null }]);
  });
});

describe("the deep_read_posting handler, over the model budget", () => {
  test("adds an over_budget read and calls nothing", async () => {
    const postingId = addPosting();
    spend(database, ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub(claudeAnswer(ANSWER));

    await run(claude, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(reads()).toMatchObject([
      { state: "over_budget", last_error: null, knockouts: null },
    ]);
  });

  test("reads for a task that says ignoreBudget", async () => {
    const postingId = addPosting();
    spend(database, ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub(claudeAnswer(ANSWER));

    await run(claude, { postingId, ignoreBudget: true });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(reads()).toMatchObject([{ state: "done" }]);
  });
});

// As after a skipped read and a press of Retry.
async function retrySkippedRead(
  claude: ReturnType<typeof claudeStub>,
): Promise<number> {
  const postingId = addPosting();
  spend(database, ALLOWANCE_MICRODOLLARS);
  await run(claude, { postingId });
  expect(reads()).toMatchObject([{ state: "over_budget" }]);
  expect(queueDeepReadOnRequest(database, postingId, NOW)).toBe(true);
  return postingId;
}

// Its lock ran out on its last try.
function stopWorkerForTheThirdTime(): void {
  database
    .prepare(
      `UPDATE task SET status = 'running', attempts = 3, locked_until = ?`,
    )
    .run(minutesBefore(NOW, 1).toISOString());
}

describe("the deep_read_posting task that Retry queued", () => {
  test("reads a job that was skipped for the budget, with the budget still used up", async () => {
    const claude = claudeStub(claudeAnswer(ANSWER));
    const postingId = await retrySkippedRead(claude);

    expect(await tickAt(claude, 0)).toBe("done");

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(findPostingRead(database, postingId)?.latest.state).toBe("done");
  });

  test("leaves a failed read as the newest when the worker stopped partway for the third time", async () => {
    const claude = claudeStub();
    const postingId = await retrySkippedRead(claude);
    stopWorkerForTheThirdTime();

    await tickAt(claude, 0);

    expect(claude.create).not.toHaveBeenCalled();
    expect(reads()).toMatchObject([
      { state: "over_budget" },
      { state: "failed" },
    ]);
    expect(findPostingRead(database, postingId)?.latest.state).toBe("failed");
  });
});

describe("the deep_read_posting task, when it fails", () => {
  test("adds one failed read for an answer that cannot be used, and the task is done", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    const claude = claudeStub(claudeAnswer({ ...ANSWER, asks: [] }));

    expect(await tickAt(claude, 0)).toBe("done");

    expect(deepReadTask()).toMatchObject({ status: "done", attempts: 1 });
    expect(reads()).toMatchObject([
      {
        state: "failed",
        last_error: "Claude's answer has no ask that is in the posting.",
      },
    ]);
    expect(modelCalls(database)).toHaveLength(1);
  });

  test("adds one failed read with the reason after the third failed try, and none before", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    const reason = new Error("The service could not be reached.");
    const claude = claudeStub(reason, reason, reason);

    expect(await tickAt(claude, 0)).toBe("failed");
    expect(await tickAt(claude, 1)).toBe("failed");
    expect(reads()).toEqual([]);
    expect(await tickAt(claude, 2)).toBe("failed");

    expect(deepReadTask()).toMatchObject({ status: "failed", attempts: 3 });
    expect(reads()).toMatchObject([
      { state: "failed", last_error: "The service could not be reached." },
    ]);
  });

  test("adds one failed read with the reason when the worker stopped partway for the third time", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    stopWorkerForTheThirdTime();
    const claude = claudeStub();

    await tickAt(claude, 0);
    await tickAt(claude, 1);

    expect(claude.create).not.toHaveBeenCalled();
    expect(reads()).toMatchObject([
      {
        state: "failed",
        last_error: "The worker stopped while it was running this task.",
      },
    ]);
  });

  test("asks claude-sonnet-5-6 once Sonnet is picked, and the read's row names it", async () => {
    const postingId = addPosting();
    savePostingReader(database, "sonnet", NOW);
    const claude = claudeStub(claudeAnswer(ANSWER));

    await run(claude, { postingId });

    expect(claude.create.mock.calls[0][0].model).toBe("claude-sonnet-5-6");
    expect(reads()).toMatchObject([
      { state: "done", model: "claude-sonnet-5-6" },
    ]);
  });

  test("names, in the failed row, the reader in use at the last failed try", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    const reason = new Error("The service could not be reached.");
    const claude = claudeStub(reason, reason, reason);
    await tickAt(claude, 0);
    await tickAt(claude, 1);
    savePostingReader(database, "sonnet", NOW);

    await tickAt(claude, 2);

    expect(reads()).toMatchObject([
      { state: "failed", model: "claude-sonnet-5-6" },
    ]);
  });
});
