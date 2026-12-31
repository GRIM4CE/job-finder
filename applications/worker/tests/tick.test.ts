import { openTestDatabase } from "@job-finder/database/test-database";
import type { Database } from "@job-finder/database/database-connection";
import { queueTask, type TaskRow } from "@job-finder/database/task-queries";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { runTick } from "../tick.ts";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const ERROR_LIMIT = 500;
const LONG_ERROR_LENGTH = 800;
const THREE_TICKS = 3;
const MINUTES_PER_DAY = 1440;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function minutesFrom(minutes: number): Date {
  return minutesAfter(NOW, minutes);
}

function tasks(): TaskRow[] {
  return database.prepare("SELECT * FROM task ORDER BY id").all() as TaskRow[];
}

describe("runTick", () => {
  test("schedules a poll_mail task, claims it, runs its handler and finishes it done", async () => {
    const handler = vi.fn(() => Promise.resolve());

    await runTick(database, NOW, { poll_mail: handler });

    expect(handler).toHaveBeenCalledExactlyOnceWith(database, NOW, {});
    expect(tasks()).toMatchObject([
      {
        kind: "poll_mail",
        status: "done",
        attempts: 1,
        locked_until: null,
        finished_at: NOW.toISOString(),
      },
    ]);
  });

  test("gives a handler the task's payload, parsed from JSON", async () => {
    queueTask(database, "read_listing", { postingId: 7 }, NOW, NOW);
    const handler = vi.fn(() => Promise.resolve());

    await runTick(database, NOW, { read_listing: handler });

    expect(handler).toHaveBeenCalledExactlyOnceWith(database, NOW, {
      postingId: 7,
    });
  });

  test("does nothing in the next tick: the next check is due 15 minutes after the last", async () => {
    const handler = vi.fn(() => Promise.resolve());
    await runTick(database, NOW, { poll_mail: handler });

    await runTick(database, minutesFrom(1), { poll_mail: handler });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(tasks()).toHaveLength(2);
    expect(tasks()[1]).toMatchObject({
      status: "queued",
      run_after: minutesFrom(15).toISOString(),
    });

    await runTick(database, minutesFrom(15), { poll_mail: handler });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  test("a handler that throws puts the task back to queued, due one minute later, with last_error", async () => {
    const handler = vi.fn(() => Promise.reject(new Error("Google is down")));

    await runTick(database, NOW, { poll_mail: handler });

    expect(tasks()).toMatchObject([
      {
        status: "queued",
        attempts: 1,
        run_after: minutesFrom(1).toISOString(),
        last_error: "Google is down",
      },
    ]);
  });

  test("on its third attempt a task that throws becomes failed", async () => {
    const handler = vi.fn(() => Promise.reject(new Error("still down")));

    await runTick(database, NOW, { poll_mail: handler });
    await runTick(database, minutesFrom(1), { poll_mail: handler });
    await runTick(database, minutesFrom(2), { poll_mail: handler });

    expect(handler).toHaveBeenCalledTimes(3);
    expect(tasks()).toMatchObject([
      {
        status: "failed",
        attempts: 3,
        last_error: "still down",
        finished_at: minutesFrom(2).toISOString(),
      },
    ]);
  });

  test("a failed check is tried again 15 minutes later, never at once", async () => {
    const handler = vi.fn(() => Promise.reject(new Error("down")));
    await runTick(database, NOW, { poll_mail: handler });
    await runTick(database, minutesFrom(1), { poll_mail: handler });
    await runTick(database, minutesFrom(2), { poll_mail: handler });

    await runTick(database, minutesFrom(3), { poll_mail: handler });

    expect(tasks()).toHaveLength(2);
    expect(tasks()[1]).toMatchObject({
      status: "queued",
      attempts: 0,
      run_after: minutesFrom(17).toISOString(),
    });
    expect(handler).toHaveBeenCalledTimes(3);
  });

  test("leaves a task of a kind it has no handler for as it is, and still runs the others", async () => {
    queueTask(database, "read_listing", { postingId: 7 }, minutesFrom(-1), NOW);
    const handler = vi.fn(() => Promise.resolve());

    for (let tick = 0; tick < THREE_TICKS; tick += 1) {
      await runTick(database, minutesFrom(tick), { poll_mail: handler });
    }

    expect(handler).toHaveBeenCalledTimes(1);
    expect(tasks()[0]).toMatchObject({
      kind: "read_listing",
      status: "queued",
      attempts: 0,
      run_after: minutesFrom(-1).toISOString(),
      locked_until: null,
      last_error: null,
      finished_at: null,
    });
    expect(tasks()[1]).toMatchObject({ kind: "poll_mail", status: "done" });
  });

  test("leaves a running task of an unknown kind whose lock ran out on its third attempt as it is", async () => {
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, locked_until, created_at)
         VALUES ('read_listing', '{"postingId":7}', 'running', 3, ?, ?, ?)`,
      )
      .run(NOW.toISOString(), minutesFrom(-1).toISOString(), NOW.toISOString());
    const before = tasks()[0];

    await runTick(database, NOW, { poll_mail: vi.fn() });

    expect(tasks()[0]).toEqual(before);
  });

  test("takes up a running task whose lock has passed", async () => {
    const handler = vi.fn(() => Promise.resolve());
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, locked_until, created_at)
         VALUES ('poll_mail', '{}', 'running', 1, ?, ?, ?)`,
      )
      .run(NOW.toISOString(), minutesFrom(-1).toISOString(), NOW.toISOString());

    await runTick(database, NOW, { poll_mail: handler });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(tasks()).toMatchObject([{ status: "done", attempts: 2 }]);
  });

  test("says what happened: done after a handler that finishes, failed after one that throws, idle when nothing is due", async () => {
    const works = vi.fn(() => Promise.resolve());
    const breaks = vi.fn(() => Promise.reject(new Error("down")));

    expect(await runTick(database, NOW, { poll_mail: works })).toBe("done");
    expect(await runTick(database, minutesFrom(1), { poll_mail: works })).toBe(
      "idle",
    );
    expect(
      await runTick(database, minutesFrom(15), { poll_mail: breaks }),
    ).toBe("failed");
  });

  test("queues close_silent_applications once, due at once, and the next is due 24 hours after it finishes", async () => {
    const handler = vi.fn(() => Promise.resolve());

    await runTick(database, NOW, { close_silent_applications: handler });

    expect(handler).toHaveBeenCalledExactlyOnceWith(database, NOW, {});
    const silentTasks = tasks().filter(
      (task) => task.kind === "close_silent_applications",
    );
    expect(silentTasks).toMatchObject([
      { status: "done", finished_at: NOW.toISOString() },
    ]);

    await runTick(database, minutesFrom(1), {
      close_silent_applications: handler,
    });
    const next = tasks().filter(
      (task) => task.kind === "close_silent_applications",
    )[1];
    expect(next).toMatchObject({
      status: "queued",
      run_after: minutesFrom(MINUTES_PER_DAY).toISOString(),
    });
  });

  test("queues no close_silent_applications task without a handler for it", async () => {
    await runTick(database, NOW, { poll_mail: vi.fn(() => Promise.resolve()) });

    expect(tasks().map((task) => task.kind)).toEqual(["poll_mail"]);
  });

  test("a tick with no handlers at all is idle", async () => {
    expect(await runTick(database, NOW, {})).toBe("idle");
  });

  test("keeps the first 500 characters of a long error message", async () => {
    const handler = vi.fn(() =>
      Promise.reject(new Error("x".repeat(LONG_ERROR_LENGTH))),
    );

    await runTick(database, NOW, { poll_mail: handler });

    expect(tasks()[0].last_error).toBe("x".repeat(ERROR_LIMIT));
  });

  test("throws an error from outside a handler", async () => {
    database.exec("DROP TABLE task");

    await expect(runTick(database, NOW, {})).rejects.toThrow(/task/);
  });
});
