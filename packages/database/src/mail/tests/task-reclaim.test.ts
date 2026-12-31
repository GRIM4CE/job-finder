import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  claimDueTask,
  completeTask,
  failTask,
  scheduleTask,
  type TaskRow,
} from "../task-queries.ts";

const KIND = "poll_mail";
const INTERVAL_MINUTES = 15;
const NOW = new Date("2026-12-10T12:00:00.000Z");
// More than the five minutes a claim locks the task for.
const LOCK_RAN_OUT_MINUTES = 6;
const LATE_MINUTES = LOCK_RAN_OUT_MINUTES + 1;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function readTask(taskId: number): TaskRow {
  return database
    .prepare("SELECT * FROM task WHERE id = ?")
    .get(taskId) as TaskRow;
}

function claimed(now: Date): TaskRow {
  const task = claimDueTask(database, now, [KIND]);
  if (task === undefined) {
    throw new Error("Expected a task to be claimed.");
  }
  return task;
}

// The first worker is still running and ends later.
function reclaimedAfterLockRanOut(): { first: TaskRow; second: TaskRow } {
  scheduleTask(database, KIND, INTERVAL_MINUTES, NOW);
  const first = claimed(NOW);
  const second = claimed(minutesAfter(NOW, LOCK_RAN_OUT_MINUTES));
  expect(second).toMatchObject({ id: first.id, attempts: 2 });
  return { first, second };
}

describe("a task that another worker claimed after its lock ran out", () => {
  test("a late completeTask from the first worker changes nothing, and the second worker can still complete it", () => {
    const { first, second } = reclaimedAfterLockRanOut();
    const lateAt = minutesAfter(NOW, LATE_MINUTES);

    expect(completeTask(database, first, lateAt)).toBe(false);

    expect(readTask(first.id)).toMatchObject({
      status: "running",
      attempts: 2,
      finished_at: null,
    });
    expect(completeTask(database, second, lateAt)).toBe(true);
    expect(readTask(first.id).status).toBe("done");
  });

  test("a late failTask from the first worker changes nothing, and the second worker can still fail it", () => {
    const { first, second } = reclaimedAfterLockRanOut();
    const lateAt = minutesAfter(NOW, LATE_MINUTES);

    expect(failTask(database, first, "late", lateAt)).toBe(false);

    expect(readTask(first.id)).toMatchObject({
      status: "running",
      attempts: 2,
      last_error: null,
    });
    expect(failTask(database, second, "down", lateAt)).toBe(true);
    expect(readTask(first.id)).toMatchObject({
      status: "queued",
      last_error: "down",
    });
  });
});
