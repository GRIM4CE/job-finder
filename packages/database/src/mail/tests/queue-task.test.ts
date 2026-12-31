import { daysAfter, daysBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  claimDueTask,
  hasDueTask,
  queuePostingTaskNow,
  queueTask,
  scheduleTask,
} from "../task-queries.ts";

const KIND = "read_listing";
const NOW = new Date("2026-12-10T12:00:00.000Z");
const LONG_AGO_DAYS = 31;
const RECENT_DAYS = 29;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function endedTask(kind: string, finishedAt: Date): void {
  database
    .prepare(
      `INSERT INTO task
         (kind, payload, status, attempts, run_after, created_at, finished_at)
       VALUES (?, '{}', 'done', 1, ?, ?, ?)`,
    )
    .run(
      kind,
      finishedAt.toISOString(),
      finishedAt.toISOString(),
      finishedAt.toISOString(),
    );
}

function kindsOfTasks(): string[] {
  return (
    database.prepare("SELECT kind FROM task ORDER BY id").all() as {
      kind: string;
    }[]
  ).map((row) => row.kind);
}

describe("queueTask", () => {
  test("inserts a queued task with the payload as JSON, due when asked, and returns its row", () => {
    const task = queueTask(database, KIND, { postingId: 7 }, NOW, NOW);

    expect(task).toMatchObject({
      kind: KIND,
      payload: '{"postingId":7}',
      status: "queued",
      attempts: 0,
      run_after: NOW.toISOString(),
      created_at: NOW.toISOString(),
      locked_until: null,
      last_error: null,
      finished_at: null,
    });
    expect(database.prepare("SELECT * FROM task").all()).toEqual([task]);
  });

  test("makes a task that claimDueTask takes once it is due, and not before", () => {
    const later = daysAfter(NOW, 1);
    queueTask(database, KIND, { postingId: 1 }, later, NOW);

    expect(claimDueTask(database, NOW, [KIND])).toBeUndefined();
    expect(claimDueTask(database, later, [KIND])).toMatchObject({ kind: KIND });
  });

  test("inserts a task of the kind even while another is queued", () => {
    queueTask(database, KIND, { postingId: 1 }, NOW, NOW);
    queueTask(database, KIND, { postingId: 2 }, NOW, NOW);

    expect(kindsOfTasks()).toEqual([KIND, KIND]);
  });

  test("deletes the tasks of its kind that ended over 30 days ago, and keeps newer ones and other kinds", () => {
    endedTask(KIND, daysBefore(NOW, LONG_AGO_DAYS));
    endedTask(KIND, daysBefore(NOW, RECENT_DAYS));
    endedTask("poll_mail", daysBefore(NOW, LONG_AGO_DAYS));

    queueTask(database, KIND, { postingId: 1 }, NOW, NOW);

    expect(kindsOfTasks()).toEqual([KIND, "poll_mail", KIND]);
  });

  test("leaves the way scheduleTask schedules a kind alone", () => {
    queueTask(database, "poll_mail", {}, NOW, NOW);

    expect(scheduleTask(database, "poll_mail", 15, NOW)).toBeUndefined();
  });
});

describe("queuePostingTaskNow with a task of the kind running", () => {
  function runningTask(postingId: number) {
    queueTask(database, KIND, { postingId }, NOW, NOW);
    claimDueTask(database, NOW, [KIND]);
    return tasks()[0];
  }

  function tasks() {
    return database.prepare("SELECT * FROM task ORDER BY id").all();
  }

  test("lets the running one ignore the budget, changes nothing else on it, and adds another", () => {
    const running = runningTask(7);

    queuePostingTaskNow(database, KIND, 7, NOW, { isBudgetIgnored: true });

    const [first, second] = tasks();
    expect(first).toEqual({
      ...running,
      payload: '{"postingId":7,"ignoreBudget":true}',
    });
    expect(first).toMatchObject({ status: "running", attempts: 1 });
    expect(second).toMatchObject({
      status: "queued",
      payload: '{"postingId":7,"ignoreBudget":true}',
    });
  });

  test("leaves the running one alone when the budget counts", () => {
    const running = runningTask(7);

    queuePostingTaskNow(database, KIND, 7, NOW, { isBudgetIgnored: false });

    expect(tasks()).toEqual([
      running,
      expect.objectContaining({ payload: '{"postingId":7}' }),
    ]);
  });

  test("leaves another posting's running task alone", () => {
    const running = runningTask(8);

    queuePostingTaskNow(database, KIND, 7, NOW, { isBudgetIgnored: true });

    expect(tasks()[0]).toEqual(running);
    expect(tasks()).toHaveLength(2);
  });
});

describe("hasDueTask", () => {
  test.each([
    ["due now", NOW],
    ["due since yesterday", daysBefore(NOW, 1)],
  ])("is true with a queued task of the kind %s", (_name, runAfter) => {
    queueTask(database, KIND, { postingId: 1 }, runAfter, NOW);

    expect(hasDueTask(database, KIND, NOW)).toBe(true);
  });

  test("is false with none, one queued for later, or one of another kind", () => {
    expect(hasDueTask(database, KIND, NOW)).toBe(false);

    queueTask(database, KIND, { postingId: 1 }, daysAfter(NOW, 1), NOW);
    queueTask(database, "another_kind", { postingId: 1 }, NOW, NOW);

    expect(hasDueTask(database, KIND, NOW)).toBe(false);
  });

  test("is false with the kind's only task running", () => {
    queueTask(database, KIND, { postingId: 1 }, NOW, NOW);
    claimDueTask(database, NOW, [KIND]);

    expect(hasDueTask(database, KIND, NOW)).toBe(false);
  });
});
