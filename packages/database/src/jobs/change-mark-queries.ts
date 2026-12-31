import type { Database } from "../database-connection.ts";

// Stands for what the pages of jobs follow: it changes when a task is
// added, ends or is put back for a try, and when a job's status changes. The
// status list matches the index task_open, so finished tasks are not read.
export function readChangeMark(database: Database): string {
  const row = database
    .prepare(
      `SELECT concat_ws('-',
                coalesce((SELECT max(id) FROM task), 0),
                count(*),
                coalesce(sum(attempts) FILTER (WHERE status = 'queued'), 0),
                coalesce((SELECT max(id) FROM status_event), 0)) AS mark
         FROM task
        WHERE status IN ('queued', 'running')`,
    )
    .get() as { mark: string };
  return row.mark;
}
