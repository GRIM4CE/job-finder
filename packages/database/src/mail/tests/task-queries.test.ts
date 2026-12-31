import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  claimDueTask,
  completeTask,
  failTask,
  findLatestFinishedTask,
  scheduleTask,
  type TaskRow,
} from "../task-queries.ts";

const KIND = "poll_mail";
const CLAIMED_KINDS = [KIND, "another_kind", "first", "second", "late"];
const INTERVAL_MINUTES = 15;
const NOW = new Date("2026-12-10T12:00:00.000Z");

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

function taskCount(): number {
  const row = database
    .prepare("SELECT count(*) AS task_count FROM task")
    .get() as { task_count: number };
  return row.task_count;
}

function scheduled(now: Date = NOW): TaskRow {
  const task = scheduleTask(database, KIND, INTERVAL_MINUTES, now);
  if (task === undefined) {
    throw new Error("Expected a task to be scheduled.");
  }
  return task;
}

function claimed(now: Date = NOW): TaskRow {
  const task = claimDueTask(database, now, CLAIMED_KINDS);
  if (task === undefined) {
    throw new Error("Expected a task to be claimed.");
  }
  return task;
}

describe("scheduleTask", () => {
  test("inserts one queued task due now when the table is empty, and nothing the second time", () => {
    const task = scheduled();

    expect(task).toMatchObject({
      kind: KIND,
      payload: "{}",
      status: "queued",
      attempts: 0,
      run_after: NOW.toISOString(),
      locked_until: null,
      last_error: null,
      created_at: NOW.toISOString(),
      finished_at: null,
    });
    expect(scheduleTask(database, KIND, INTERVAL_MINUTES, NOW)).toBeUndefined();
    expect(taskCount()).toBe(1);
  });

  test("inserts nothing while a task of the kind is running", () => {
    scheduled();
    claimed();

    expect(scheduleTask(database, KIND, INTERVAL_MINUTES, NOW)).toBeUndefined();
    expect(taskCount()).toBe(1);
  });

  test("inserts a task due 15 minutes after the finish of a task that is done", () => {
    scheduled();
    const running = claimed();
    completeTask(database, running, NOW);

    const next = scheduled(minutesAfter(NOW, 1));

    expect(next.run_after).toBe(
      minutesAfter(NOW, INTERVAL_MINUTES).toISOString(),
    );
    expect(taskCount()).toBe(2);
  });

  test("inserts a task due 15 minutes after the finish of a task that failed", () => {
    const first = scheduled();
    database.prepare("UPDATE task SET attempts = 2 WHERE id = ?").run(first.id);
    const running = claimed();
    failTask(database, running, "gave up", NOW);
    expect(readTask(first.id).status).toBe("failed");

    const next = scheduled(minutesAfter(NOW, 1));

    expect(next.run_after).toBe(
      minutesAfter(NOW, INTERVAL_MINUTES).toISOString(),
    );
  });

  test("keeps tasks of another kind apart", () => {
    scheduled();

    const other = scheduleTask(database, "another_kind", INTERVAL_MINUTES, NOW);

    expect(other?.kind).toBe("another_kind");
  });
});

describe("scheduleTask pruning", () => {
  const DAY_MINUTES = 24 * 60;

  function finishedTask(kind: string, finishedAt: Date, status = "done"): void {
    database
      .prepare(
        `INSERT INTO task
           (kind, payload, status, attempts, run_after, created_at, finished_at)
         VALUES (?, '{}', ?, 1, ?, ?, ?)`,
      )
      .run(
        kind,
        status,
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

  test("deletes tasks of the kind that finished over 30 days ago, done or failed, and keeps newer ones and other kinds", () => {
    finishedTask(KIND, minutesAfter(NOW, -31 * DAY_MINUTES));
    finishedTask(KIND, minutesAfter(NOW, -40 * DAY_MINUTES), "failed");
    finishedTask(KIND, minutesAfter(NOW, -29 * DAY_MINUTES));
    finishedTask("another_kind", minutesAfter(NOW, -90 * DAY_MINUTES));

    scheduled();

    expect(kindsOfTasks()).toEqual([KIND, "another_kind", KIND]);
  });

  test("never deletes a queued or running task, however old", () => {
    const old = scheduled(minutesAfter(NOW, -60 * DAY_MINUTES));
    claimed(minutesAfter(NOW, -60 * DAY_MINUTES));

    scheduleTask(database, KIND, INTERVAL_MINUTES, NOW);

    expect(readTask(old.id).status).toBe("running");
  });
});

describe("claimDueTask", () => {
  test("takes a due queued task, locks it for five minutes and counts the attempt; a second claim finds nothing", () => {
    const task = scheduled();

    const taken = claimed();

    expect(taken).toMatchObject({
      id: task.id,
      status: "running",
      attempts: 1,
      locked_until: minutesAfter(NOW, 5).toISOString(),
    });
    expect(claimDueTask(database, NOW, CLAIMED_KINDS)).toBeUndefined();
  });

  test("finds nothing when the only task is not due yet", () => {
    scheduled(minutesAfter(NOW, 10));

    expect(claimDueTask(database, NOW, CLAIMED_KINDS)).toBeUndefined();
  });

  test("takes a running task whose lock has passed, and not one whose lock has not", () => {
    scheduled();
    claimed();

    expect(
      claimDueTask(database, minutesAfter(NOW, 4), CLAIMED_KINDS),
    ).toBeUndefined();
    const again = claimDueTask(database, minutesAfter(NOW, 6), CLAIMED_KINDS);
    expect(again).toMatchObject({ status: "running", attempts: 2 });
  });

  test("fails a running task whose lock has passed with its attempts used up, and claims the next due task in the same call", () => {
    const stuck = scheduled();
    database.prepare("UPDATE task SET attempts = 2 WHERE id = ?").run(stuck.id);
    claimed();
    const waiting = scheduleTask(
      database,
      "another_kind",
      INTERVAL_MINUTES,
      NOW,
    );
    const later = minutesAfter(NOW, 6);

    const taken = claimDueTask(database, later, CLAIMED_KINDS);

    expect(taken).toMatchObject({ id: waiting?.id, attempts: 1 });
    expect(readTask(stuck.id)).toMatchObject({
      status: "failed",
      attempts: 3,
      locked_until: null,
      finished_at: later.toISOString(),
      last_error: "The worker stopped while it was running this task.",
    });
    expect(claimDueTask(database, later, CLAIMED_KINDS)).toBeUndefined();
  });

  test("lets the next task of that kind be scheduled once the stuck one is failed", () => {
    const stuck = scheduled();
    database.prepare("UPDATE task SET attempts = 2 WHERE id = ?").run(stuck.id);
    claimed();
    const later = minutesAfter(NOW, 6);

    expect(claimDueTask(database, later, CLAIMED_KINDS)).toBeUndefined();

    expect(scheduleTask(database, KIND, INTERVAL_MINUTES, later)).toMatchObject(
      {
        status: "queued",
        run_after: minutesAfter(later, INTERVAL_MINUTES).toISOString(),
      },
    );
  });

  test("does not fail a running task whose lock has not passed", () => {
    const task = scheduled();
    database.prepare("UPDATE task SET attempts = 2 WHERE id = ?").run(task.id);
    claimed();

    expect(
      claimDueTask(database, minutesAfter(NOW, 4), CLAIMED_KINDS),
    ).toBeUndefined();

    expect(readTask(task.id).status).toBe("running");
  });

  test("takes the earliest run_after first, and the lowest id among equals", () => {
    const insert = database.prepare(
      `INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
       VALUES ('first', ?, 'queued', 0, ?, ?)`,
    );
    insert.run(
      '{"name":"late"}',
      "2026-12-10T11:30:00.000Z",
      NOW.toISOString(),
    );
    insert.run(
      '{"name":"first"}',
      "2026-12-10T11:00:00.000Z",
      NOW.toISOString(),
    );
    insert.run(
      '{"name":"second"}',
      "2026-12-10T11:00:00.000Z",
      NOW.toISOString(),
    );

    expect(claimed().payload).toBe('{"name":"first"}');
    expect(claimed().payload).toBe('{"name":"second"}');
    expect(claimed().payload).toBe('{"name":"late"}');
  });
});

describe("completeTask", () => {
  test("sets the task done with its finish time and no lock", () => {
    const task = scheduled();
    const running = claimed();

    completeTask(database, running, minutesAfter(NOW, 1));

    expect(readTask(task.id)).toMatchObject({
      status: "done",
      finished_at: minutesAfter(NOW, 1).toISOString(),
      locked_until: null,
    });
  });
});

describe("completeTask when the task is not running", () => {
  test("changes nothing for a task that is queued again", () => {
    const task = scheduled();
    const running = claimed();
    failTask(database, running, "Google is down", NOW);

    const isChanged = completeTask(database, running, minutesAfter(NOW, 1));

    expect(isChanged).toBe(false);
    expect(readTask(task.id)).toMatchObject({
      status: "queued",
      finished_at: null,
      last_error: "Google is down",
    });
  });

  test("changes nothing for a task that is already failed", () => {
    const task = scheduled();
    database.prepare("UPDATE task SET attempts = 2 WHERE id = ?").run(task.id);
    const running = claimed();
    failTask(database, running, "gave up", NOW);

    const isChanged = completeTask(database, running, minutesAfter(NOW, 1));

    expect(isChanged).toBe(false);
    expect(readTask(task.id)).toMatchObject({
      status: "failed",
      finished_at: NOW.toISOString(),
    });
  });

  test("keeps the first finish time when called twice", () => {
    const task = scheduled();
    const running = claimed();
    completeTask(database, running, NOW);

    const isChanged = completeTask(database, running, minutesAfter(NOW, 1));

    expect(isChanged).toBe(false);
    expect(readTask(task.id).finished_at).toBe(NOW.toISOString());
  });
});

describe("failTask", () => {
  test("puts the task back to queued, due one minute later, with the message", () => {
    const task = scheduled();
    const running = claimed();

    failTask(database, running, "Google is down", NOW);

    expect(readTask(task.id)).toMatchObject({
      status: "queued",
      attempts: 1,
      run_after: minutesAfter(NOW, 1).toISOString(),
      locked_until: null,
      last_error: "Google is down",
      finished_at: null,
    });
  });

  test("fails the task on its third attempt", () => {
    const task = scheduled();
    failTask(database, claimed(), "first", NOW);
    failTask(
      database,
      claimed(minutesAfter(NOW, 1)),
      "second",
      minutesAfter(NOW, 1),
    );
    expect(readTask(task.id).status).toBe("queued");
    const third = claimed(minutesAfter(NOW, 2));

    failTask(database, third, "third", minutesAfter(NOW, 2));

    expect(readTask(task.id)).toMatchObject({
      status: "failed",
      attempts: 3,
      last_error: "third",
      locked_until: null,
      finished_at: minutesAfter(NOW, 2).toISOString(),
    });
  });

  test("changes nothing for a task that is not running", () => {
    const task = scheduled();

    const isChanged = failTask(database, task, "late", NOW);

    expect(isChanged).toBe(false);
    expect(readTask(task.id)).toMatchObject({
      status: "queued",
      attempts: 0,
      last_error: null,
    });
  });

  test("changes nothing for a task that is already done", () => {
    const task = scheduled();
    const running = claimed();
    completeTask(database, running, NOW);

    const isChanged = failTask(database, running, "late", minutesAfter(NOW, 1));

    expect(isChanged).toBe(false);
    expect(readTask(task.id)).toMatchObject({
      status: "done",
      finished_at: NOW.toISOString(),
      last_error: null,
    });
  });
});

function insertFinished(
  status: "done" | "failed",
  finishedAt: Date,
  lastError: string | null,
): number {
  const row = database
    .prepare(
      `INSERT INTO task (kind, payload, status, attempts, run_after, last_error, created_at, finished_at)
       VALUES (?, '{}', ?, 1, ?, ?, ?, ?)
       RETURNING id`,
    )
    .get(
      KIND,
      status,
      finishedAt.toISOString(),
      lastError,
      finishedAt.toISOString(),
      finishedAt.toISOString(),
    ) as { id: number };
  return row.id;
}

describe("findLatestFinishedTask", () => {
  test("is undefined when no task has ended, including one queued or running", () => {
    expect(findLatestFinishedTask(database, KIND)).toBeUndefined();
    scheduled();
    expect(findLatestFinishedTask(database, KIND)).toBeUndefined();
    claimed();
    expect(findLatestFinishedTask(database, KIND)).toBeUndefined();
  });

  test("is undefined for a task queued again after a failed attempt", () => {
    scheduled();
    const running = claimed();
    failTask(database, running, "down", NOW);

    expect(findLatestFinishedTask(database, KIND)).toBeUndefined();
  });

  test("returns the task that ended last, done or failed, whatever order they were made in", () => {
    insertFinished("done", NOW, null);
    const failedId = insertFinished(
      "failed",
      minutesAfter(NOW, INTERVAL_MINUTES),
      "Google is down",
    );
    insertFinished("done", minutesAfter(NOW, -INTERVAL_MINUTES), null);

    expect(findLatestFinishedTask(database, KIND)).toMatchObject({
      id: failedId,
      status: "failed",
      last_error: "Google is down",
    });
  });

  test("ignores the tasks of another kind", () => {
    scheduled();
    const running = claimed();
    completeTask(database, running, NOW);

    expect(findLatestFinishedTask(database, "other")).toBeUndefined();
  });
});
