import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import {
  listSkillRatings,
  queueRatingTask,
  RATE_BULLETS_TASK_KIND,
} from "@job-finder/database/skill-rating-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { SKILL_LIST } from "@job-finder/posting-reading/skill-list";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createRateBullets,
  queueMissingRatings,
} from "../rate-bullets-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { FIXTURE_BANK } from "./bank-state.ts";
import { NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  drainTasks,
  drainThroughRetries,
  spendAllowance,
} from "./replaced-state.ts";
import {
  createWorkerFolder,
  removeWorkerFolder,
  WORKER,
  workerEnvironment,
} from "./worker-process.ts";

const AGENT_PORTAL = "Led a team of four to replace the agent portal.";
const REWORDED = "Led a team of five to replace the agent portal.";
const BULLET_COUNT = 6;
const NEVER_RATED = [
  "professional experience",
  "degree or education",
  "domain experience",
  "portfolio or work samples",
];
const RATED_COUNT = SKILL_LIST.length - NEVER_RATED.length;

let database: Database;
let models: ReturnType<typeof recordingModels>;
let handlers: TaskHandlers;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
  handlers = {
    [RATE_BULLETS_TASK_KIND]: createRateBullets(models.dependencies),
  };
});

afterEach(() => {
  database.close();
});

function storeCopy(
  into: Database,
  fileVersion = "1.0.0",
  change: (file: string) => string = (file) => file,
): void {
  addBankVersionIfNewer(into, {
    fileVersion,
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: change(readFileSync(FIXTURE_BANK, "utf8")),
  });
}

// The tick schedules a mail check of its own.
const tasks = () =>
  database
    .prepare(
      "SELECT status, attempts, payload FROM task WHERE kind = 'rate_bullets' ORDER BY id",
    )
    .all()
    .map((row) => ({ ...row }));

const ratings = () => listSkillRatings(database).map((row) => ({ ...row }));

const askedNamesOf = (request: string) =>
  [...request.split("\nBULLETS\n")[0].matchAll(/^\d+\. (.*)$/gm)].map(
    ([, name]) => name,
  );

describe("the rate_bullets task", () => {
  test("stores a row for every pair of a rated name and a bullet, none included", async () => {
    storeCopy(database);

    await drainTasks(database, handlers);

    const rows = ratings();
    expect(rows).toHaveLength(RATED_COUNT * BULLET_COUNT);
    expect(
      new Set(rows.map((row) => `${row.skill_key}|${row.text}`)).size,
    ).toBe(rows.length);
    for (const name of NEVER_RATED) {
      expect(rows.map((row) => row.skill_key)).not.toContain(`skill:${name}`);
      expect(askedNamesOf(models.gradingRequests[0])).not.toContain(name);
    }
    expect(rows).toContainEqual(
      expect.objectContaining({
        skill_key: "skill:mentoring",
        text: AGENT_PORTAL,
        match: "full",
        reason: 'The line holds "Led a team".',
      }),
    );
    expect(rows).toContainEqual(
      expect.objectContaining({
        skill_key: "skill:testing",
        text: AGENT_PORTAL,
        match: "none",
        reason: null,
      }),
    );
    expect(models.claudeFeatures).toEqual(["bullet_grading"]);
    expect(askedNamesOf(models.gradingRequests[0])).toHaveLength(RATED_COUNT);
    expect(models.gradingRequests[0]).toContain(
      "mentoring\n   - coaching, teaching and unblocking other engineers",
    );
    expect(tasks()).toMatchObject([{ status: "done" }]);
  });

  test("makes no call when nothing is missing", async () => {
    storeCopy(database);
    await drainTasks(database, handlers);
    const first = ratings();

    queueRatingTask(database, NOW, { isBudgetIgnored: false });
    await drainTasks(database, handlers);

    expect(models.claudeFeatures).toEqual(["bullet_grading"]);
    expect(ratings()).toEqual(first);
    expect(tasks().map(({ status }) => status)).toEqual(["done", "done"]);
  });

  test("sends a reworded bullet alone in one call, and leaves the other rows", async () => {
    storeCopy(database);
    await drainTasks(database, handlers);
    const first = ratings();

    storeCopy(database, "1.1.0", (file) =>
      file.replace(AGENT_PORTAL, REWORDED),
    );
    await drainTasks(database, handlers);

    expect(models.gradingRequests).toHaveLength(2);
    expect(models.gradingRequests[1].split("\nBULLETS\n")[1]).toBe(
      `1. ${REWORDED}`,
    );
    expect(ratings()).toHaveLength(first.length + RATED_COUNT);
    expect(ratings().slice(0, first.length)).toEqual(first);
  });

  test("makes no call with no copy of the bank", async () => {
    queueRatingTask(database, NOW, { isBudgetIgnored: false });

    await drainTasks(database, handlers);

    expect(models.claudeFeatures).toEqual([]);
    expect(tasks()).toMatchObject([{ status: "done" }]);
  });
});

describe("the last failure of a rating", () => {
  test("is after three failed calls, with no row stored", async () => {
    storeCopy(database);
    models.failing = new Set(["bullet_grading"]);

    await drainThroughRetries(database, handlers);

    expect(models.claudeFeatures).toEqual([
      "bullet_grading",
      "bullet_grading",
      "bullet_grading",
    ]);
    expect(tasks()).toMatchObject([{ status: "failed", attempts: 3 }]);
    expect(ratings()).toEqual([]);
  });

  test("over the budget is done with no call and no row", async () => {
    storeCopy(database);
    spendAllowance(database);

    await drainTasks(database, handlers);

    expect(models.claudeFeatures).toEqual([]);
    expect(tasks()).toMatchObject([{ status: "done" }]);
    expect(ratings()).toEqual([]);
  });

  test("is followed by Retry's task, which calls past the budget", async () => {
    storeCopy(database);
    spendAllowance(database);
    await drainTasks(database, handlers);

    queueRatingTask(database, NOW, { isBudgetIgnored: true });
    await drainTasks(database, handlers);

    expect(models.claudeFeatures).toEqual(["bullet_grading"]);
    expect(ratings()).toHaveLength(RATED_COUNT * BULLET_COUNT);
  });
});

describe("the worker's start", () => {
  const clearTasks = () => {
    database.exec("DELETE FROM task");
  };

  test("queues nothing with no bank", () => {
    expect(queueMissingRatings(database, NOW)).toBe(false);
    expect(tasks()).toEqual([]);
  });

  test("queues one task with a pair missing", () => {
    storeCopy(database);
    clearTasks();

    expect(queueMissingRatings(database, NOW)).toBe(true);

    expect(tasks()).toEqual([{ status: "queued", attempts: 0, payload: "{}" }]);
  });

  test("queues nothing with every pair rated", async () => {
    storeCopy(database);
    await drainTasks(database, handlers);
    clearTasks();

    expect(queueMissingRatings(database, NOW)).toBe(false);

    expect(tasks()).toEqual([]);
  });

  test("runs the rating of a bank that had no task", () => {
    const worker = createWorkerFolder();
    const stored = openDatabase(worker.databasePath);
    storeCopy(stored);
    stored.exec("DELETE FROM task");
    stored.close();

    const run = spawnSync(process.execPath, [WORKER, "until-idle"], {
      env: workerEnvironment(worker),
      encoding: "utf8",
    });

    const after = openDatabase(worker.databasePath);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("will rate the resume bank's bullets");
    expect(listSkillRatings(after)).toHaveLength(RATED_COUNT * BULLET_COUNT);
    after.close();
    removeWorkerFolder(worker);
  });
});
