import { daysBefore, minutesAfter } from "@job-finder/utilities/moments";
import { type Database, runInTransaction } from "../database-connection.ts";

export type TaskStatus = "queued" | "running" | "done" | "failed";

export type TaskRow = {
  readonly id: number;
  readonly kind: string;
  readonly payload: string;
  readonly status: TaskStatus;
  readonly attempts: number;
  readonly run_after: string;
  readonly locked_until: string | null;
  readonly last_error: string | null;
  readonly created_at: string;
  readonly finished_at: string | null;
};

const LOCK_MINUTES = 5;
const RETRY_DELAY_MINUTES = 1;
const MAX_ATTEMPTS = 3;
const FINISHED_TASK_RETENTION_DAYS = 30;
const WORKER_STOPPED_MESSAGE =
  "The worker stopped while it was running this task.";
const EMPTY_PAYLOAD = "{}";

// Queued or running.
export function hasOpenTask(database: Database, kind: string): boolean {
  return (
    database
      .prepare(
        "SELECT 1 FROM task WHERE kind = ? AND status IN ('queued', 'running') LIMIT 1",
      )
      .get(kind) !== undefined
  );
}

// Queued with its time come. A running task does not count.
export function hasDueTask(
  database: Database,
  kind: string,
  now: Date,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM task
          WHERE kind = ? AND status = 'queued' AND run_after <= ? LIMIT 1`,
      )
      .get(kind, now.toISOString()) !== undefined
  );
}

// For a task whose payload names a posting, in any status.
export function hasPostingTask(
  database: Database,
  kind: string,
  postingId: number,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM task
          WHERE kind = ? AND json_extract(payload, '$.postingId') = ? LIMIT 1`,
      )
      .get(kind, postingId) !== undefined
  );
}

export function hasOpenPostingTask(
  database: Database,
  kind: string,
  postingId: number,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM task
          WHERE kind = ? AND status IN ('queued', 'running')
            AND json_extract(payload, '$.postingId') = ? LIMIT 1`,
      )
      .get(kind, postingId) !== undefined
  );
}

function latestFinishedAt(database: Database, kind: string): string | null {
  const row = database
    .prepare(
      `SELECT max(finished_at) AS latest FROM task
        WHERE kind = ? AND status IN ('done', 'failed')`,
    )
    .get(kind) as { latest: string | null };
  return row.latest;
}

function deleteOldFinishedTasks(
  database: Database,
  kind: string,
  now: Date,
): void {
  const cutoff = daysBefore(now, FINISHED_TASK_RETENTION_DAYS).toISOString();
  database
    .prepare(
      `DELETE FROM task
        WHERE kind = ? AND status IN ('done', 'failed') AND finished_at < ?`,
    )
    .run(kind, cutoff);
}

// The latest end is read before old tasks are deleted, so an interval longer
// than the retention period still counts.
export function scheduleTask(
  database: Database,
  kind: string,
  intervalMinutes: number,
  now: Date,
): TaskRow | undefined {
  return runInTransaction(database, () => {
    const latest = latestFinishedAt(database, kind);
    deleteOldFinishedTasks(database, kind, now);
    if (hasOpenTask(database, kind)) {
      return undefined;
    }
    const runAfter =
      latest === null
        ? now.toISOString()
        : minutesAfter(new Date(latest), intervalMinutes).toISOString();
    return database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
         VALUES (?, ?, 'queued', 0, ?, ?)
         RETURNING *`,
      )
      .get(kind, EMPTY_PAYLOAD, runAfter, now.toISOString()) as TaskRow;
  });
}

// Unlike scheduleTask, it inserts even when a task of the kind is open.
export function queueTask(
  database: Database,
  kind: string,
  payload: unknown,
  runAfter: Date,
  now: Date,
): TaskRow {
  return runInTransaction(database, () => {
    deleteOldFinishedTasks(database, kind, now);
    return database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
         VALUES (?, ?, 'queued', 0, ?, ?)
         RETURNING *`,
      )
      .get(
        kind,
        JSON.stringify(payload),
        runAfter.toISOString(),
        now.toISOString(),
      ) as TaskRow;
  });
}

// A queued task of the kind stands for a new one: a running one does not count,
// because it may have read the data before it changed. With isBudgetIgnored the
// queued one is due now and runs past the budget.
export function queueOneTask(
  database: Database,
  kind: string,
  now: Date,
  { isBudgetIgnored }: { readonly isBudgetIgnored: boolean },
): void {
  runInTransaction(database, () => {
    const queued = database
      .prepare("SELECT 1 FROM task WHERE kind = ? AND status = 'queued'")
      .get(kind);
    if (queued === undefined) {
      const payload = isBudgetIgnored ? { ignoreBudget: true } : {};
      queueTask(database, kind, payload, now, now);
    } else if (isBudgetIgnored) {
      database
        .prepare(
          `UPDATE task
              SET run_after = ?,
                  payload = json_set(payload, '$.ignoreBudget', json('true'))
            WHERE kind = ? AND status = 'queued'`,
        )
        .run(now.toISOString(), kind);
    }
  });
}

// Only the payload changes, so the try under way is left as it is.
export function ignoreBudgetOfRunningTask(
  database: Database,
  kind: string,
  postingId: number,
): void {
  database
    .prepare(
      `UPDATE task
          SET payload = json_set(payload, '$.ignoreBudget', json('true'))
        WHERE kind = ? AND status = 'running'
          AND json_extract(payload, '$.postingId') = ?`,
    )
    .run(kind, postingId);
}

// A queued task of the kind moves to now, or else one is added: a running one
// does not count. With isBudgetIgnored a running one's payload says so too, so
// its retry and its failure step run past the budget.
export function queuePostingTaskNow(
  database: Database,
  kind: string,
  postingId: number,
  now: Date,
  { isBudgetIgnored }: { readonly isBudgetIgnored: boolean },
): void {
  runInTransaction(database, () => {
    if (isBudgetIgnored) {
      ignoreBudgetOfRunningTask(database, kind, postingId);
    }
    const moved = database
      .prepare(
        `UPDATE task
            SET run_after = ?,
                payload = IIF(?, json_set(payload, '$.ignoreBudget', json('true')), payload)
          WHERE kind = ? AND status = 'queued'
            AND json_extract(payload, '$.postingId') = ?`,
      )
      .run(now.toISOString(), isBudgetIgnored ? 1 : 0, kind, postingId);
    if (moved.changes === 0) {
      const payload = isBudgetIgnored
        ? { postingId, ignoreBudget: true }
        : { postingId };
      queueTask(database, kind, payload, now, now);
    }
  });
}

// It runs in the transaction that failed the task.
export type FailedForGood = (task: TaskRow) => void;

// A lock that ran out means the worker died in the task. Once its attempts are
// used the task is failed, or one that kills the worker would be taken forever
// and, being open, would keep later tasks of its kind from being scheduled.
function failExhaustedTasks(
  database: Database,
  now: Date,
  kindsJson: string,
  onFailedForGood: FailedForGood | undefined,
): void {
  const failed = database
    .prepare(
      `UPDATE task
          SET status = 'failed', finished_at = ?, locked_until = NULL,
              last_error = ?
        WHERE status = 'running' AND locked_until < ? AND attempts >= ?
          AND kind IN (SELECT value FROM json_each(?))
        RETURNING *`,
    )
    .all(
      now.toISOString(),
      WORKER_STOPPED_MESSAGE,
      now.toISOString(),
      MAX_ATTEMPTS,
      kindsJson,
    ) as TaskRow[];
  for (const task of failed) {
    onFailedForGood?.(task);
  }
}

// A kind earlier in kinds goes first, then the earliest run_after and lowest id.
// A kind not in kinds is left untouched, for a worker that handles it, and so
// is a task isHeld says yes to. onFailedForGood runs inside the transaction.
export function claimDueTask(
  database: Database,
  now: Date,
  kinds: readonly string[],
  onFailedForGood?: FailedForGood,
  isHeld?: (task: TaskRow) => boolean,
): TaskRow | undefined {
  const kindsJson = JSON.stringify(kinds);
  return runInTransaction(database, () => {
    failExhaustedTasks(database, now, kindsJson, onFailedForGood);
    const due = database
      .prepare(
        `SELECT task.* FROM task
           JOIN json_each(?) AS wanted ON wanted.value = task.kind
          WHERE (status = 'queued' AND run_after <= ?)
             OR (status = 'running' AND locked_until < ?)
          ORDER BY wanted.key, run_after, task.id`,
      )
      .all(kindsJson, now.toISOString(), now.toISOString()) as TaskRow[];
    const task = due.find((candidate) => isHeld?.(candidate) !== true);
    return task === undefined ? undefined : lockTask(database, task.id, now);
  });
}

function lockTask(database: Database, id: number, now: Date): TaskRow {
  return database
    .prepare(
      `UPDATE task
          SET status = 'running', locked_until = ?, attempts = attempts + 1
        WHERE id = ?
        RETURNING *`,
    )
    .get(minutesAfter(now, LOCK_MINUTES).toISOString(), id) as TaskRow;
}

// A worker whose lock ran out holds an older attempt count than the one that
// claimed the task since, so it cannot end the newer attempt.
export type ClaimedTask = Pick<TaskRow, "id" | "attempts">;

// A task in any other state, or on a later attempt, is left as it is, so a late
// call cannot undo what has happened to the task since.
export function completeTask(
  database: Database,
  claimed: ClaimedTask,
  now: Date,
): boolean {
  return runInTransaction(database, () => {
    const result = database
      .prepare(
        `UPDATE task
            SET status = 'done', finished_at = ?, locked_until = NULL
          WHERE id = ? AND attempts = ? AND status = 'running'`,
      )
      .run(now.toISOString(), claimed.id, claimed.attempts);
    return result.changes > 0;
  });
}

// A task that is not running, or is on a later attempt than the one claimed, is
// left as it is. onFailedForGood runs in the same transaction.
export function failTask(
  database: Database,
  claimed: ClaimedTask,
  errorMessage: string,
  now: Date,
  onFailedForGood?: FailedForGood,
): boolean {
  return runInTransaction(database, () => {
    const task = updateFailedTask(database, claimed, errorMessage, now);
    if (task?.status === "failed") {
      onFailedForGood?.(task);
    }
    return task !== undefined;
  });
}

function updateFailedTask(
  database: Database,
  claimed: ClaimedTask,
  errorMessage: string,
  now: Date,
): TaskRow | undefined {
  return database
    .prepare(
      `UPDATE task
          SET status = CASE WHEN attempts < ? THEN 'queued' ELSE 'failed' END,
              run_after = CASE WHEN attempts < ? THEN ? ELSE run_after END,
              finished_at = CASE WHEN attempts < ? THEN NULL ELSE ? END,
              locked_until = NULL,
              last_error = ?
        WHERE id = ? AND attempts = ? AND status = 'running'
        RETURNING *`,
    )
    .get(
      MAX_ATTEMPTS,
      MAX_ATTEMPTS,
      minutesAfter(now, RETRY_DELAY_MINUTES).toISOString(),
      MAX_ATTEMPTS,
      now.toISOString(),
      errorMessage,
      claimed.id,
      claimed.attempts,
    ) as TaskRow | undefined;
}

// A task queued for another attempt has not ended.
export function findLatestFinishedTask(
  database: Database,
  kind: string,
): TaskRow | undefined {
  return database
    .prepare(
      `SELECT * FROM task
        WHERE kind = ? AND status IN ('done', 'failed')
        ORDER BY finished_at DESC, id DESC
        LIMIT 1`,
    )
    .get(kind) as TaskRow | undefined;
}
