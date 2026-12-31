import type { Database } from "../database-connection.ts";
import { IS_AGENCY_SQL } from "./agency-queries.ts";
import { hasOwnerTextSql } from "./owner-text-rules.ts";
import type { PostingRow } from "./posting-queries.ts";
import { READ_LISTING_TASK_KIND } from "./listing-queries.ts";
import { POSTED_OR_SEEN_AT, postingCutoff } from "./posting-limits.ts";
import {
  AGENCIES_SHOWN_SQL,
  CONTRACTS_SHOWN_SQL,
} from "./search-setting-queries.ts";

// A waiting listing with no last_error was never tried and is in no view.
export type UnverifiedPostingRow = PostingRow & {
  readonly is_agency: 0 | 1;
  readonly read_status: "waiting" | "missing";
  readonly last_error: string;
  readonly read_task_status: "queued" | "running" | null;
  readonly read_task_run_after: string | null;
};

// The one parameter is the cutoff. An unread listing has no posted date, so
// this is the first-seen time.
const UNVERIFIED_CONDITIONS = `
  ${POSTED_OR_SEEN_AT} > ?
  AND posting.id NOT IN (SELECT posting_id FROM saved_job)
  AND ${AGENCIES_SHOWN_SQL}
  AND ${CONTRACTS_SHOWN_SQL}
  AND NOT ${hasOwnerTextSql("posting.id")}
  AND (
    listing.read_status = 'missing'
    OR (listing.read_status = 'waiting' AND listing.last_error IS NOT NULL)
  )`;

// A column of the posting's next read task. For a query that has posting.
export function openReadSql(column: string): string {
  return `(SELECT task.${column} FROM task
            WHERE task.kind = '${READ_LISTING_TASK_KIND}'
              AND task.status IN ('queued', 'running')
              AND json_extract(task.payload, '$.postingId') = posting.id
            ORDER BY task.run_after, task.id LIMIT 1)`;
}

export function countUnverifiedPostings(database: Database, now: Date): number {
  const row = database
    .prepare(
      `SELECT count(*) AS posting_count FROM posting
         JOIN listing ON listing.posting_id = posting.id
        WHERE ${UNVERIFIED_CONDITIONS}`,
    )
    .get(postingCutoff(now)) as { posting_count: number };
  return row.posting_count;
}

export function listUnverifiedPostings(
  database: Database,
  now: Date,
  limit: number,
  offset = 0,
): UnverifiedPostingRow[] {
  return database
    .prepare(
      `SELECT posting.*, listing.read_status, listing.last_error,
              ${IS_AGENCY_SQL} AS is_agency,
              ${openReadSql("status")} AS read_task_status,
              ${openReadSql("run_after")} AS read_task_run_after
         FROM posting
         JOIN listing ON listing.posting_id = posting.id
        WHERE ${UNVERIFIED_CONDITIONS}
        ORDER BY posting.first_seen_at DESC, posting.id DESC
        LIMIT ? OFFSET ?`,
    )
    .all(postingCutoff(now), limit, offset) as UnverifiedPostingRow[];
}
