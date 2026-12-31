import { type Database, runInTransaction } from "../database-connection.ts";
import { queueTask } from "../mail/task-queries.ts";
import { postingCutoff } from "./posting-limits.ts";
import { DISMISSED_STATUS } from "./saved-job-statuses.ts";

// The payload is JSON: {"postingId": <id>, "tries": <refusals so far>}.
export const READ_POSTED_TIME_TASK_KIND = "read_posted_time";

// A read listing with no posted time is one from before migration 0015, or one
// whose page gives none. Claude's reads are left out: asking again costs money.
const WITHOUT_POSTED_TIME = `
  SELECT posting.id FROM posting
    JOIN listing ON listing.posting_id = posting.id
    LEFT JOIN saved_job ON saved_job.posting_id = posting.id
   WHERE listing.read_status = 'read'
     AND listing.reader IN ('built_in', 'linkedin')
     AND listing.posted_at IS NULL
     AND CASE WHEN saved_job.id IS NULL THEN posting.first_seen_at > ?
              ELSE saved_job.status <> ? END
     AND NOT EXISTS (
       SELECT 1 FROM task
        WHERE task.kind = ?
          AND json_extract(task.payload, '$.postingId') = posting.id)
   ORDER BY posting.first_seen_at DESC, posting.id DESC`;

export function queuePostedTimeRead(
  database: Database,
  payload: { readonly postingId: number; readonly tries: number },
  runAfter: Date,
  now: Date,
): void {
  queueTask(database, READ_POSTED_TIME_TASK_KIND, payload, runAfter, now);
}

// For the saved jobs and the postings still on New. One already asked for is
// skipped, so a second call adds nothing. It returns how many it queued.
export function queueMissingPostedTimes(database: Database, now: Date): number {
  return runInTransaction(database, () => {
    const postings = database
      .prepare(WITHOUT_POSTED_TIME)
      .all(
        postingCutoff(now),
        DISMISSED_STATUS,
        READ_POSTED_TIME_TASK_KIND,
      ) as { id: number }[];
    for (const { id } of postings) {
      queuePostedTimeRead(database, { postingId: id, tries: 0 }, now, now);
    }
    return postings.length;
  });
}

// A page read late gives a rough age ("1 week ago") or the date of a repost. A
// job was posted no later than its alert came, so that is the latest it can be.
export function savePostedTime(
  database: Database,
  postingId: number,
  postedAt: string,
): void {
  database
    .prepare(
      `UPDATE listing
          SET posted_at = min(?, (
                SELECT first_seen_at FROM posting
                 WHERE posting.id = listing.posting_id))
        WHERE posting_id = ? AND posted_at IS NULL`,
    )
    .run(postedAt, postingId);
}
