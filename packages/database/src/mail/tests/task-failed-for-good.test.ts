import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { claimDueTask, failTask, queueTask } from "../task-queries.ts";

const KINDS = ["read_listing"];
const NOW = new Date("2026-12-10T12:00:00.000Z");
const LOCK_RAN_OUT_MINUTES = 6;

let database: Database;
let clock: Date;

beforeEach(() => {
  database = openTestDatabase();
  clock = NOW;
  queueTask(database, "read_listing", { postingId: 1 }, NOW, NOW);
});

afterEach(() => {
  database.close();
});

function failTimes(times: number, onFailedForGood: () => void): void {
  for (let attempt = 0; attempt < times; attempt += 1) {
    const task = claimDueTask(database, clock, KINDS);
    if (task === undefined) {
      throw new Error("Expected a task to be claimed.");
    }
    failTask(database, task, "Boom.", clock, onFailedForGood);
    clock = minutesAfter(clock, 1);
  }
}

describe("failTask", () => {
  test("gives the callback the failed row after the third attempt only", () => {
    const callback = vi.fn();

    failTimes(2, callback);
    expect(callback).not.toHaveBeenCalled();

    failTimes(1, callback);
    expect(callback).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: "failed", last_error: "Boom." }),
    );
  });

  test("does not call it when another worker holds a later attempt", () => {
    const callback = vi.fn();
    const first = claimDueTask(database, NOW, KINDS);
    claimDueTask(database, minutesAfter(NOW, LOCK_RAN_OUT_MINUTES), KINDS);

    const isChanged = failTask(
      database,
      { id: first?.id ?? 0, attempts: 3 },
      "Late.",
      NOW,
      callback,
    );

    expect(isChanged).toBe(false);
    expect(callback).not.toHaveBeenCalled();
  });
});

describe("claimDueTask", () => {
  test("gives the callback a task a dead worker used up, with the stopped message", () => {
    const callback = vi.fn();
    let now = NOW;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      claimDueTask(database, now, KINDS);
      now = minutesAfter(now, LOCK_RAN_OUT_MINUTES);
    }

    claimDueTask(database, now, KINDS, callback);

    expect(callback).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        status: "failed",
        last_error: "The worker stopped while it was running this task.",
      }),
    );
  });
});
