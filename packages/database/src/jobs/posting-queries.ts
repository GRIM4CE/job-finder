import type { Database } from "../database-connection.ts";
import type { TaskStatus } from "../mail/task-queries.ts";
import type { JobBoard } from "./board-job-queries.ts";
import {
  LOWEST_NEW_SCORE,
  POSTED_OR_SEEN_AT,
  postingCutoff,
} from "./posting-limits.ts";
import { IS_AGENCY_SQL } from "./agency-queries.ts";
import {
  hasOwnerTextSql,
  LINK_BOARD_SQL,
  POSTING_LINK_SQL,
} from "./owner-text-rules.ts";
import {
  AGENCIES_SHOWN_SQL,
  CONTRACTS_SHOWN_SQL,
} from "./search-setting-queries.ts";
import {
  POSTING_READ_SQL,
  type PostingReadFields,
  withPostingRead,
} from "./posting-read-columns.ts";
import {
  LATEST_SCORE_JOIN,
  newestScoreTaskStatusSql,
} from "./score-queries.ts";

export type PostingRow = {
  readonly id: number;
  readonly canonical_key: string;
  // The company's part of canonical_key; the database fills it in.
  readonly company_key: string;
  readonly title: string;
  readonly company: string;
  readonly location: string | null;
  readonly url: string | null;
  readonly first_seen_at: string;
  readonly last_seen_at: string;
  // Null for a posting from alert email.
  readonly board: JobBoard | null;
};

export type NewPosting = {
  readonly canonicalKey: string;
  readonly title: string;
  readonly company: string;
  readonly location: string | undefined;
  readonly url: string | undefined;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly board?: JobBoard;
};

export function insertPosting(
  database: Database,
  posting: NewPosting,
): PostingRow {
  return database
    .prepare(
      `INSERT INTO posting
         (canonical_key, title, company, location, url, first_seen_at,
          last_seen_at, board)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      posting.canonicalKey,
      posting.title,
      posting.company,
      posting.location ?? null,
      posting.url ?? null,
      posting.firstSeenAt,
      posting.lastSeenAt,
      posting.board ?? null,
    ) as PostingRow;
}

// Times are ISO 8601 UTC text, so comparing them as text compares them in time.
// A posting from a board keeps its first-seen time, which its age counts from.
export function recordPostingSeen(
  database: Database,
  postingId: number,
  seenAt: string,
): void {
  database
    .prepare(
      `UPDATE posting
          SET first_seen_at = IIF(board IS NULL, min(first_seen_at, ?), first_seen_at),
              last_seen_at = max(last_seen_at, ?)
        WHERE id = ?`,
    )
    .run(seenAt, seenAt, postingId);
}

// The score's fields are null when the posting has none; summary also when the
// score predates it, and company_label when the score has no label.
export type NewPostingRow = PostingRow & {
  // The board whose link url is, null for any other link.
  readonly link_board: JobBoard | null;
  readonly is_agency: 0 | 1;
  readonly industry: string | null;
  readonly posted_at: string | null;
  readonly summary: string | null;
  readonly company_label: string | null;
  readonly can_do: number | null;
  readonly want_it: number | null;
  readonly worth_applying: number | null;
  readonly score_task_status: TaskStatus | null;
  readonly has_profile: 0 | 1;
  // Undefined with no read in use.
  readonly posting_read: PostingReadFields | undefined;
};

export function findPostingById(
  database: Database,
  postingId: number,
): PostingRow | undefined {
  return database
    .prepare("SELECT * FROM posting WHERE id = ?")
    .get(postingId) as PostingRow | undefined;
}

// "low" holds what "new" leaves out for its score alone.
export type PostingFeed = "new" | "low";

const SCORE_CONDITIONS: Readonly<Record<PostingFeed, string>> = {
  new: `(score.id IS NULL OR score.worth_applying >= ${String(LOWEST_NEW_SCORE)})`,
  low: `score.worth_applying < ${String(LOWEST_NEW_SCORE)}`,
};

// "date" is newest first: the posted time on New, and the time a saved job
// reached its status elsewhere. "score" is highest first, unscored jobs last.
export type JobsSort = "date" | "score";

export type JobsPage = {
  readonly limit: number;
  readonly offset?: number;
  readonly sort?: JobsSort;
};

// SQLite sorts null as the lowest value, so a descending order ends with it.
export function jobsOrderSql(
  sort: JobsSort = "date",
  dateOrder: string,
): string {
  return sort === "score"
    ? `score.worth_applying DESC, ${dateOrder}`
    : dateOrder;
}

const FEED_DATE_ORDER = `${POSTED_OR_SEEN_AT} DESC, posting.id DESC`;

const FEED_TABLES = `
  posting
  JOIN listing ON listing.posting_id = posting.id
  ${LATEST_SCORE_JOIN}`;

// A posting with no listing, a waiting or a missing one
// (unless the owner typed its text), one not filtered yet and a filtered one
// pass for no list. It needs the listing joined, left or not.
export const PASSED_FILTER_CONDITIONS = `
  (listing.read_status = 'read' OR ${hasOwnerTextSql("posting.id")})
  AND NOT EXISTS (
    SELECT 1 FROM filter_verdict
     WHERE filter_verdict.posting_id = posting.id
       AND filter_verdict.outcome = 'filtered')
  AND EXISTS (
    SELECT 1 FROM filter_verdict WHERE filter_verdict.posting_id = posting.id)`;

// The lists add to those conditions an age, that the posting is not saved and
// that no switch of the owner's hides it. The one parameter is the cutoff.
const FEED_CONDITIONS = `
  ${POSTED_OR_SEEN_AT} > ?
  AND posting.id NOT IN (SELECT posting_id FROM saved_job)
  AND ${AGENCIES_SHOWN_SQL}
  AND ${CONTRACTS_SHOWN_SQL}
  AND ${PASSED_FILTER_CONDITIONS}`;

export function countFeedPostings(
  database: Database,
  feed: PostingFeed,
  now: Date,
): number {
  const row = database
    .prepare(
      `SELECT count(*) AS posting_count FROM ${FEED_TABLES}
        WHERE ${FEED_CONDITIONS} AND ${SCORE_CONDITIONS[feed]}`,
    )
    .get(postingCutoff(now)) as { posting_count: number };
  return row.posting_count;
}

export function listFeedPostings(
  database: Database,
  feed: PostingFeed,
  now: Date,
  page: JobsPage,
): { postings: NewPostingRow[]; total: number } {
  const rows = database
    .prepare(
      `SELECT posting.id, posting.canonical_key, posting.company_key,
              posting.title, posting.company, posting.location,
              ${POSTING_LINK_SQL} AS url,
              ${LINK_BOARD_SQL} AS link_board,
              posting.first_seen_at, posting.last_seen_at, posting.board,
              listing.industry, listing.posted_at,
              ${IS_AGENCY_SQL} AS is_agency,
              score.can_do, score.want_it, score.worth_applying,
              score.summary, score.company_label,
              ${newestScoreTaskStatusSql("posting.id")} AS score_task_status,
              EXISTS (SELECT 1 FROM profile_version) AS has_profile,
              ${POSTING_READ_SQL}
         FROM ${FEED_TABLES}
        WHERE ${FEED_CONDITIONS} AND ${SCORE_CONDITIONS[feed]}
        ORDER BY ${jobsOrderSql(page.sort, FEED_DATE_ORDER)}
        LIMIT ? OFFSET ?`,
    )
    .all(postingCutoff(now), page.limit, page.offset ?? 0) as (Omit<
    NewPostingRow,
    "posting_read"
  > & { posting_read: string | null })[];
  const postings = rows.map(withPostingRead);
  return { postings, total: countFeedPostings(database, feed, now) };
}
