// The resume that was sent with each move to Applied (record 0149). Rows are
// never changed or deleted.
import type { Database } from "../database-connection.ts";
import {
  APPLIED_TO_STATUSES,
  isAppliedTo,
} from "../jobs/saved-job-statuses.ts";

export type SentResumeRow = {
  readonly id: number;
  readonly resume_id: number;
  readonly status_event_id: number;
  // The number as sent. Null when there was none.
  readonly phone: string | null;
  readonly created_at: string;
};

// What is read of the status event of a move to Applied.
type MoveToApplied = {
  readonly id: number;
  readonly saved_job_id: number;
  readonly from_status: string | null;
  readonly recorded_at: string;
};

// The newest one of a job that is applied to.
export function findSentResume(
  database: Database,
  savedJobId: number,
): SentResumeRow | undefined {
  const placeholders = APPLIED_TO_STATUSES.map(() => "?").join(", ");
  return database
    .prepare(
      `SELECT sent_resume.* FROM sent_resume
         JOIN resume ON resume.id = sent_resume.resume_id
         JOIN saved_job ON saved_job.id = resume.saved_job_id
        WHERE saved_job.id = ? AND saved_job.status IN (${placeholders})
        ORDER BY sent_resume.id DESC LIMIT 1`,
    )
    .get(savedJobId, ...APPLIED_TO_STATUSES) as SentResumeRow | undefined;
}

// The resume on the job's page, and its number: its own with a PDF, else the
// one saved now.
function resumeOnPageOf(database: Database, savedJobId: number) {
  return database
    .prepare(
      `SELECT id AS resume_id,
              CASE WHEN page_count IS NULL
                THEN (SELECT phone FROM owner_contact)
                ELSE phone END AS phone
         FROM resume
        WHERE saved_job_id = ? AND state = 'built'
        ORDER BY id DESC LIMIT 1`,
    )
    .get(savedJobId) as Pick<SentResumeRow, "resume_id" | "phone"> | undefined;
}

// A job applied to before the move keeps what it showed then. With no built
// resume nothing is kept.
export function keepSentResume(database: Database, sent: MoveToApplied): void {
  const earlier = isAppliedTo(sent.from_status)
    ? findSentResume(database, sent.saved_job_id)
    : undefined;
  const kept = earlier ?? resumeOnPageOf(database, sent.saved_job_id);
  if (kept === undefined) {
    return;
  }
  database
    .prepare(
      `INSERT INTO sent_resume
         (resume_id, status_event_id, phone, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(kept.resume_id, sent.id, kept.phone, sent.recorded_at);
}
