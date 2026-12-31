import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { insertDeepRead } from "@job-finder/database/deep-read-queries";
import {
  insertSuggestedSkillNames,
  listSuggestedSkillNames,
} from "@job-finder/database/suggested-skill-name-queries";
import type { TaskRow } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { SKILL_LIST_VERSION } from "@job-finder/posting-reading/skill-list";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createSuggestSkillNames } from "../suggest-skill-names-handler.ts";
import { runTick } from "../tick.ts";
import {
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
} from "./listing-state.ts";
import { addPassed, spendAllowance } from "./replaced-state.ts";

const KIND = "suggest_skill_names";
const HOURS_PER_DAY = 24;
const RUN_BEFORE = "2026-12-04T12:00:00.000Z";
const GROUP = {
  name: "vendor management",
  meaning: "an invented meaning",
  entries: [1, 2],
};
const GROUPED = claudeAnswer({ groups: [GROUP], covered: [] });
const NO_GROUPS = claudeAnswer({ groups: [], covered: [] });
const NOT_A_GROUPING = claudeAnswer({ names: [] });
const DOWN = new Error("The service is down.");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function daysLater(days: number): Date {
  return hoursAfter(NOW, days * HOURS_PER_DAY);
}

// A posting whose done read has one ask named "other" for each name.
function addOtherAsks(...names: readonly string[]): void {
  const postingId = addPassed(database);
  insertDeepRead(database, {
    postingId,
    state: "done",
    model: "an-invented-model",
    skillListVersion: SKILL_LIST_VERSION,
    textHash: `hash-${String(postingId)}`,
    createdAt: hoursAfter(NOW, -1).toISOString(),
    isAiFocused: false,
    knockouts: [],
    instructions: [],
    asks: names.map((name) => ({
      name,
      isOther: true,
      kind: "duty",
      label: "required",
      quotes: [`Line of ${name}.`],
    })),
  });
}

// The names of the run before, which stand for one of the postings' asks.
function addRunBefore(): void {
  runInTransaction(database, () => {
    insertSuggestedSkillNames(database, {
      names: [{ name: "localization", askIds: [1] }],
      skillListVersion: SKILL_LIST_VERSION,
      suggestedAt: RUN_BEFORE,
    });
  });
}

function twoPostings(): void {
  addOtherAsks("vendor care");
  addOtherAsks("supplier talks");
  addRunBefore();
}

function shownNames(): string[] {
  return listSuggestedSkillNames(database, SKILL_LIST_VERSION).map(
    ({ name }) => name,
  );
}

function savedRowCount(): number {
  return database.prepare("SELECT 1 FROM suggested_skill_name").all().length;
}

function groupingTasks(): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id")
    .all(KIND) as TaskRow[];
}

type Stub = ReturnType<typeof claudeStub>;

function tickAt(
  moment: Date,
  { createClaudeClient }: Stub,
  dailyCapDollars = DAILY_CAP_DOLLARS,
) {
  return runTick(database, moment, {
    [KIND]: createSuggestSkillNames({ createClaudeClient, dailyCapDollars }),
  });
}

// Every try of the task that is due now, each a minute after the one before.
async function runEveryTry(stub: Stub): Promise<void> {
  for (let hour = 0; hour < 3; hour += 1) {
    await tickAt(hoursAfter(NOW, hour), stub);
  }
}

describe("the suggest_skill_names task", () => {
  test("is due at once when it ships, and saves the run's names with one time", async () => {
    addOtherAsks("vendor care", "localizing");
    addOtherAsks("supplier talks", "translations");
    const stub = claudeStub(
      claudeAnswer({
        groups: [
          { ...GROUP, entries: [1, 3] },
          { ...GROUP, name: "localization help", entries: [2, 4] },
        ],
        covered: [],
      }),
    );

    expect(await tickAt(NOW, stub)).toBe("done");

    expect(shownNames()).toEqual(["vendor management", "localization help"]);
    expect(
      database
        .prepare("SELECT DISTINCT suggested_at FROM suggested_skill_name")
        .all()
        .map((row) => row.suggested_at),
    ).toEqual([NOW.toISOString()]);
    expect(groupingTasks()).toMatchObject([{ status: "done" }]);
  });

  test("over the model budget makes no call, saves nothing and skips the week", async () => {
    twoPostings();
    spendAllowance(database);
    const stub = claudeStub(GROUPED);

    expect(await tickAt(NOW, stub, 0)).toBe("done");
    await tickAt(daysLater(1), stub);

    expect(stub.create).not.toHaveBeenCalled();
    expect(savedRowCount()).toBe(1);
    expect(shownNames()).toEqual(["localization"]);
    expect(groupingTasks().at(-1)).toMatchObject({
      status: "queued",
      run_after: daysLater(7).toISOString(),
    });
  });

  test("with no group left saves nothing", async () => {
    twoPostings();

    expect(await tickAt(NOW, claudeStub(NO_GROUPS))).toBe("done");

    expect(savedRowCount()).toBe(1);
    expect(shownNames()).toEqual(["localization"]);
  });

  test.each([
    ["the call fails", DOWN, "The service is down."],
    [
      "the answer cannot be used",
      NOT_A_GROUPING,
      "Claude's answer is not a grouping of asks.",
    ],
  ])(
    "when %s to the last try saves nothing and keeps the error on the task",
    async (_what, reply, error) => {
      twoPostings();
      const stub = claudeStub(reply, reply, reply);

      await runEveryTry(stub);
      await tickAt(hoursAfter(NOW, 3), stub);

      expect(stub.create).toHaveBeenCalledTimes(3);
      expect(savedRowCount()).toBe(1);
      expect(shownNames()).toEqual(["localization"]);
      expect(groupingTasks()).toMatchObject([
        { status: "failed", last_error: error },
        {
          status: "queued",
          run_after: hoursAfter(NOW, 2 + 7 * HOURS_PER_DAY).toISOString(),
        },
      ]);
    },
  );

  test("makes no second call in the same week, and one a week later", async () => {
    twoPostings();
    const stub = claudeStub(GROUPED, NO_GROUPS);

    await tickAt(NOW, stub);
    expect(await tickAt(NOW, stub)).toBe("idle");
    expect(await tickAt(daysLater(6), stub)).toBe("idle");
    expect(stub.create).toHaveBeenCalledOnce();

    expect(await tickAt(daysLater(7), stub)).toBe("done");
    expect(stub.create).toHaveBeenCalledTimes(2);
  });

  test("makes no call for asks from one posting alone", async () => {
    addOtherAsks("vendor care", "supplier talks");
    const stub = claudeStub(GROUPED);

    expect(await tickAt(NOW, stub)).toBe("done");

    expect(stub.create).not.toHaveBeenCalled();
    expect(savedRowCount()).toBe(0);
  });
});
