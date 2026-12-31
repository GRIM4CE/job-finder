import type { Database } from "../database-connection.ts";
import type {
  SavedJobRow,
  SavedJobStatus,
  StatusEventRow,
} from "../jobs/saved-job-queries.ts";

export type ApplicationHistory = {
  readonly savedJobId: number;
  readonly status: SavedJobStatus;
  // The `at` of the job's first move to Applied.
  readonly appliedAt: string;
  readonly moves: readonly StatusEventRow[];
};

type AppliedJobRow = Pick<SavedJobRow, "id" | "status"> & {
  readonly applied_at: string;
};

// A job that went back and forth is one application, dated by its first move
// to Applied (record 0103). A dismissed job is left out (record 0072).
export function listApplicationHistories(
  database: Database,
): ApplicationHistory[] {
  const jobs = database
    .prepare(
      `SELECT saved_job.id, saved_job.status,
              (SELECT at FROM status_event
                WHERE saved_job_id = saved_job.id AND to_status = 'applied'
                ORDER BY id LIMIT 1) AS applied_at
         FROM saved_job
        WHERE saved_job.status != 'dismissed' AND applied_at IS NOT NULL
        ORDER BY applied_at, saved_job.id`,
    )
    .all() as AppliedJobRow[];
  const moveStatement = database.prepare(
    "SELECT * FROM status_event WHERE saved_job_id = ? ORDER BY id",
  );
  return jobs.map((job) => ({
    savedJobId: job.id,
    status: job.status,
    appliedAt: job.applied_at,
    moves: moveStatement.all(job.id) as StatusEventRow[],
  }));
}
