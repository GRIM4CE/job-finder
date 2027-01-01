import type { Database } from "../database-connection.ts";
import { POSTED_OR_SEEN_AT, postingCutoff } from "./posting-limits.ts";
import type { PostingRow } from "./posting-queries.ts";
import {
  DISMISSED_STATUS,
  ENDED_APPLICATION_STATUSES_SQL,
} from "./saved-job-statuses.ts";

export type AlertEntry = {
  readonly canonicalKey: string;
  readonly url: string | undefined;
  // When the alert was received, not when it is read.
  readonly receivedAt: string;
};

// The import wrote a whole history at once, so one
// recorded_at; a move in the app has its own. COALESCE: with no saved job the
// status is NULL, and a NULL here would make the NOT around this NULL too.
const LETS_JOB_COME_BACK = `
  (saved_job.id IS NULL AND ${POSTED_OR_SEEN_AT} <= :cutoff)
  OR COALESCE(saved_job.status IN (${ENDED_APPLICATION_STATUSES_SQL}), 0)
  OR (saved_job.status IS '${DISMISSED_STATUS}'
      AND (saved_job.closed_from IS NULL
           OR (saved_job.origin = 'import'
               AND saved_job.closed_from = 'saved'
               AND (SELECT count(DISTINCT recorded_at) FROM status_event
                     WHERE saved_job_id = saved_job.id) <= 1)))`;

const IS_POSTED_AGAIN_QUERY = `
  SELECT NOT (
    EXISTS (
      SELECT 1 FROM posting
       WHERE canonical_key = :key AND url = :url)
    OR EXISTS (
      SELECT 1 FROM sighting
        JOIN posting ON posting.id = sighting.posting_id
       WHERE posting.canonical_key = :key AND sighting.source_url = :url)
    OR EXISTS (
      SELECT 1 FROM listing
        JOIN posting ON posting.id = listing.posting_id
       WHERE posting.canonical_key = :key AND listing.company_board_url = :url)
    OR EXISTS (
      SELECT 1 FROM posting
        LEFT JOIN listing ON listing.posting_id = posting.id
        LEFT JOIN saved_job ON saved_job.posting_id = posting.id
       WHERE posting.canonical_key = :key AND NOT (${LETS_JOB_COME_BACK}))
  ) AS is_posted_again`;

// The highest id, not the newest time: some imported postings are out of order.
export function findLatestPostingByCanonicalKey(
  database: Database,
  canonicalKey: string,
): PostingRow | undefined {
  return database
    .prepare(
      "SELECT * FROM posting WHERE canonical_key = ? ORDER BY id DESC LIMIT 1",
    )
    .get(canonicalKey) as PostingRow | undefined;
}

// Whether an entry of an alert, for a company and title the app has, brings the
// job back: its link is new, and no posting with the key holds it back. An entry
// with no link never does.
export function isJobPostedAgain(
  database: Database,
  entry: AlertEntry,
): boolean {
  if (entry.url === undefined) {
    return false;
  }
  const row = database.prepare(IS_POSTED_AGAIN_QUERY).get({
    key: entry.canonicalKey,
    url: entry.url,
    cutoff: postingCutoff(new Date(entry.receivedAt)),
  }) as { is_posted_again: 0 | 1 };
  return row.is_posted_again === 1;
}
