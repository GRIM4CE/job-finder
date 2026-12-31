import { daysBefore } from "@job-finder/utilities/moments";
import { type Database, runInTransaction } from "../database-connection.ts";
import { changeSavedJobStatus } from "./saved-job-queries.ts";

export const CLOSE_SILENT_APPLICATIONS_TASK_KIND = "close_silent_applications";

export const SILENT_APPLICATION_DAYS = 30;

const MINUTES_PER_DAY = 1440;

export const CLOSE_SILENT_APPLICATIONS_INTERVAL_MINUTES = MINUTES_PER_DAY;

export const CLOSED_BY_APP_NOTE = "Closed by the app after 30 days";

type SilentApplication = {
  readonly id: number;
  readonly posting_id: number;
};

// Closes each Applied job whose latest move to Applied is 30 days old or more,
// and returns how many. The choice and the closing share one transaction, so
// a job moved meanwhile is not closed over, and a failure closes none.
export function closeSilentApplications(database: Database, now: Date): number {
  const cutoff = daysBefore(now, SILENT_APPLICATION_DAYS).toISOString();
  const closedAt = now.toISOString();
  return runInTransaction(database, () => {
    const silent = database
      .prepare(
        `SELECT saved_job.id, saved_job.posting_id FROM saved_job
          WHERE saved_job.status = 'applied'
            AND (SELECT at FROM status_event
                  WHERE saved_job_id = saved_job.id AND to_status = 'applied'
                  ORDER BY id DESC LIMIT 1) <= ?`,
      )
      .all(cutoff) as SilentApplication[];
    for (const job of silent) {
      changeSavedJobStatus(database, {
        savedJobId: job.id,
        postingId: job.posting_id,
        status: "no_response",
        at: closedAt,
        recordedAt: closedAt,
        note: CLOSED_BY_APP_NOTE,
      });
    }
    return silent.length;
  });
}
