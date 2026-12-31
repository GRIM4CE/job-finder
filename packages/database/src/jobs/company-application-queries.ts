import type { Database } from "../database-connection.ts";
import { companyKeySql } from "./owner-text-rules.ts";
import {
  MOVE_DATES_SQL,
  type SavedJobWithPosting,
} from "./saved-job-queries.ts";
import { ENDED_APPLICATION_STATUSES_SQL } from "./saved-job-statuses.ts";

// An application, live or ended, and what moveLinesOf needs to say where it
// stands.
export type CompanyApplication = Pick<
  SavedJobWithPosting,
  "status" | "closed_from" | "status_event_at" | "applied_at"
> & {
  readonly posting_id: number;
  readonly title: string;
};

// The saved jobs in Applied, Interviewing or Offer at the posting's company,
// the posting itself left out. The latest move to Applied comes first; a job
// with none comes last, and of two alike the newer saved job comes first.
export function listCompanyApplications(
  database: Database,
  postingId: number,
): CompanyApplication[] {
  return database
    .prepare(
      `SELECT other.id AS posting_id, other.title,
              saved_job.status, saved_job.closed_from,
              ${MOVE_DATES_SQL}
         FROM posting
         JOIN posting AS other
           ON ${companyKeySql("other")} = ${companyKeySql("posting")}
          AND other.id <> posting.id
         JOIN saved_job ON saved_job.posting_id = other.id
        WHERE posting.id = ?
          AND saved_job.status IN ('applied', 'interviewing', 'offer')
        ORDER BY applied_at IS NULL, applied_at DESC, saved_job.id DESC`,
    )
    .all(postingId) as CompanyApplication[];
}

// The saved jobs that ended as Rejected, Withdrawn or No response under another
// posting with the same key, the one that ended last first, then the newer
// saved job (record 0094). Accepted is not here: it never lets the job return.
export function listEndedApplications(
  database: Database,
  postingId: number,
): CompanyApplication[] {
  return database
    .prepare(
      `SELECT other.id AS posting_id, other.title,
              saved_job.status, saved_job.closed_from,
              ${MOVE_DATES_SQL}
         FROM posting
         JOIN posting AS other
           ON other.canonical_key = posting.canonical_key
          AND other.id <> posting.id
         JOIN saved_job ON saved_job.posting_id = other.id
        WHERE posting.id = ?
          AND saved_job.status IN (${ENDED_APPLICATION_STATUSES_SQL})
        ORDER BY status_event_at DESC, saved_job.id DESC`,
    )
    .all(postingId) as CompanyApplication[];
}
