import { spawnSync } from "node:child_process";
import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import { findNewestFilterSet } from "@job-finder/database/profile-filter-queries";
import { queueProfileFilterTask } from "@job-finder/database/profile-filter-task";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { queueMissingFilterSorting } from "../sort-by-profile-filters-handler.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import { NOW } from "./listing-state.ts";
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
import {
  addCounted,
  addMany,
  addVersion,
  AT,
  dismiss,
  newestSet,
  PICKS,
  recordingSorter,
  sortedIds,
  sortTasks,
} from "./profile-filter-state.ts";

let database: Database;
let handlers: TaskHandlers;
// The posting of each call, in order.
let calls: number[];
let failing: Set<number>;

beforeEach(() => {
  database = openTestDatabase();
  ({ calls, failing, handlers } = recordingSorter());
});

afterEach(() => {
  database.close();
});

const tick = () => runTick(database, NOW, handlers);

describe("the last failure of the sorting", () => {
  test("leaves the other 29 stored and the set not ready, after three tries", async () => {
    const ids = addMany(database, 30);
    failing.add(ids[20] ?? 0);
    addVersion(database, PICKS);

    await drainThroughRetries(database, handlers);

    expect(sortedIds(database)).toHaveLength(29);
    expect(sortTasks(database)).toMatchObject([
      { status: "done" },
      { status: "failed", attempts: 3 },
    ]);
    expect(newestSet(database).ready_at).toBeNull();
  });

  test("is made ready with no call once the failing job is dismissed, and stays ready when a later one fails", async () => {
    const [broken] = addMany(database, 3);
    failing.add(broken ?? 0);
    addVersion(database, PICKS);
    await drainThroughRetries(database, handlers);
    calls.length = 0;

    dismiss(database, broken ?? 0);
    await drainTasks(database, handlers);

    expect(calls).toEqual([]);
    expect(newestSet(database).ready_at).toBe(AT);

    const later = addCounted(database);
    failing.add(later);
    await drainThroughRetries(database, handlers);

    expect(calls).toEqual([later, later, later]);
    expect(sortTasks(database).at(-1)).toMatchObject({
      status: "failed",
      attempts: 3,
    });
    expect(newestSet(database).ready_at).toBe(AT);
  });

  test("stops the run at the fifth posting that fails", async () => {
    const ids = addMany(database, 8);
    for (const id of ids.slice(3)) {
      failing.add(id);
    }
    addVersion(database, PICKS);

    await tick();

    expect(calls).toEqual(ids.slice(3).toReversed());
    expect(sortedIds(database)).toEqual([]);
    expect(sortTasks(database)).toMatchObject([
      { status: "queued", attempts: 1 },
    ]);
  });

  test("over the budget is done with no call and queues nothing", async () => {
    addMany(database, 2);
    addVersion(database, PICKS);
    spendAllowance(database);

    await drainTasks(database, handlers);

    expect(calls).toEqual([]);
    expect(sortTasks(database)).toMatchObject([{ status: "done" }]);
    expect(sortTasks(database)).toHaveLength(1);
    expect(newestSet(database).ready_at).toBeNull();
  });

  test("is followed by Retry's task, which calls past the budget and passes that on", async () => {
    addMany(database, 30);
    addVersion(database, PICKS);
    spendAllowance(database);
    await drainTasks(database, handlers);

    queueProfileFilterTask(database, NOW, { isBudgetIgnored: true });
    await drainTasks(database, handlers);

    expect(calls).toHaveLength(30);
    expect(sortTasks(database).map(({ payload }) => payload)).toEqual([
      "{}",
      '{"ignoreBudget":true}',
      '{"ignoreBudget":true}',
    ]);
    expect(newestSet(database).ready_at).toBe(AT);
  });
});

describe("a newly saved job", () => {
  test("queues a task that also sorts what a failed one left", async () => {
    const [broken] = addMany(database, 2);
    failing.add(broken ?? 0);
    addVersion(database, PICKS);
    await drainThroughRetries(database, handlers);
    calls.length = 0;
    failing.clear();

    const added = addCounted(database);
    await drainTasks(database, handlers);

    expect(calls).toEqual([added, broken]);
    expect(newestSet(database).ready_at).toBe(AT);
  });

  test("queues a task that also sorts what the budget left", async () => {
    const left = addMany(database, 2);
    addVersion(database, PICKS);
    spendAllowance(database);
    await drainTasks(database, handlers);
    database.exec("DELETE FROM model_call");

    const added = addCounted(database);
    await drainTasks(database, handlers);

    expect(calls).toEqual([added, ...left.toReversed()]);
    expect(newestSet(database).ready_at).toBe(AT);
  });
});

describe("the worker's start", () => {
  const clearTasks = () => {
    database.exec("DELETE FROM task");
  };

  test.each([
    ["no profile", () => undefined],
    ["a profile with no picks", () => addVersion(database, undefined)],
  ])("queues nothing with %s", (_name, arrange) => {
    arrange();
    clearTasks();

    expect(queueMissingFilterSorting(database, NOW)).toBe(false);
    expect(sortTasks(database)).toEqual([]);
  });

  test("queues one task with a set to store", () => {
    addVersion(database, PICKS);
    clearTasks();

    expect(queueMissingFilterSorting(database, NOW)).toBe(true);

    expect(sortTasks(database)).toEqual([
      { status: "queued", attempts: 0, payload: "{}" },
    ]);
  });

  test("queues nothing with every job sorted, and one with a job left", async () => {
    addCounted(database);
    addVersion(database, PICKS);
    await drainTasks(database, handlers);
    clearTasks();

    expect(queueMissingFilterSorting(database, NOW)).toBe(false);

    addCounted(database);
    clearTasks();

    expect(queueMissingFilterSorting(database, NOW)).toBe(true);
    expect(sortTasks(database)).toHaveLength(1);
  });

  test("runs the sorting of jobs that had no task", () => {
    const worker = createWorkerFolder();
    const stored = openDatabase(worker.databasePath);
    addVersion(stored, PICKS);
    addCounted(stored);
    stored.exec("DELETE FROM task");
    stored.close();

    const run = spawnSync(process.execPath, [WORKER, "until-idle"], {
      env: workerEnvironment(worker),
      encoding: "utf8",
    });

    const after = openDatabase(worker.databasePath);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("will sort jobs under the profile's filters");
    expect(findNewestFilterSet(after)?.ready_at).not.toBeNull();
    after.close();
    removeWorkerFolder(worker);
  });
});
