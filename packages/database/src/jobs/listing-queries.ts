import { type Database, runInTransaction } from "../database-connection.ts";
import { queueTask, type TaskRow } from "../mail/task-queries.ts";
import { deleteBoardFits } from "./board-fit-queries.ts";
import { isUnread } from "./unread-listing.ts";

// The payload is JSON: {"postingId": <id>}, with "ignoreBudget": true when the
// read may run past the monthly allowance. It is defined here
// because the web app queues it and may not import the worker.
export const READ_LISTING_TASK_KIND = "read_listing";

// The payload is JSON: {"postingId": <id>}.
export const FILTER_POSTING_TASK_KIND = "filter_posting";

const LAST_ERROR_LIMIT = 500;

export type ListingReadStatus = "waiting" | "read" | "missing";

export type ListingReader = "built_in" | "linkedin" | "claude";

export type ListingRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly read_status: ListingReadStatus;
  readonly reader: ListingReader | null;
  readonly attempts: number;
  readonly is_open: 0 | 1 | null;
  readonly location_text: string | null;
  readonly salary_minimum_cents: number | null;
  readonly salary_maximum_cents: number | null;
  readonly salary_period: "year" | "hour" | null;
  readonly salary_currency: string | null;
  readonly description: string | null;
  readonly industry: string | null;
  readonly last_error: string | null;
  readonly read_at: string | null;
  readonly created_at: string;
  // Null when the page does not say, and for a page read before the column.
  readonly posted_at: string | null;
  // Null for a listing not read from a company's board.
  readonly company_board_url: string | null;
};

export type ListingRead = {
  // Undefined for a job from a board, whose page no reader read.
  readonly reader: ListingReader | undefined;
  readonly isOpen: boolean | undefined;
  readonly locationText: string | undefined;
  readonly salaryMinimumCents: number | undefined;
  readonly salaryMaximumCents: number | undefined;
  readonly salaryPeriod: "year" | "hour" | undefined;
  readonly salaryCurrency: string | undefined;
  readonly description: string | undefined;
  readonly industry: string | undefined;
  readonly postedAt: string | undefined;
};

// What fits a last_error column.
export function cutError(errorText: string): string {
  return errorText.slice(0, LAST_ERROR_LIMIT);
}

function openFlag(isOpen: boolean | undefined): 0 | 1 | null {
  if (isOpen === undefined) {
    return null;
  }
  return isOpen ? 1 : 0;
}

// Throws when the posting has a listing: the table's unique constraint refuses
// it.
export function insertWaitingListing(
  database: Database,
  postingId: number,
  createdAt: string,
): ListingRow {
  return database
    .prepare(
      `INSERT INTO listing (posting_id, read_status, attempts, created_at)
       VALUES (?, 'waiting', 0, ?)
       RETURNING *`,
    )
    .get(postingId, createdAt) as ListingRow;
}

export function findListing(
  database: Database,
  postingId: number,
): ListingRow | undefined {
  return database
    .prepare("SELECT * FROM listing WHERE posting_id = ?")
    .get(postingId) as ListingRow | undefined;
}

export function countListingFetch(
  database: Database,
  postingId: number,
): number {
  const row = database
    .prepare(
      `UPDATE listing SET attempts = attempts + 1
        WHERE posting_id = ?
        RETURNING attempts`,
    )
    .get(postingId) as { attempts: number } | undefined;
  return row?.attempts ?? 0;
}

export function recordListingError(
  database: Database,
  postingId: number,
  errorText: string,
): void {
  database
    .prepare("UPDATE listing SET last_error = ? WHERE posting_id = ?")
    .run(cutError(errorText), postingId);
}

// A listing reaches read only through saveListingRead and markListingGone,
// which call this, so every reader is covered.
function queueFilterPosting(
  database: Database,
  postingId: number,
  at: string,
): void {
  const moment = new Date(at);
  queueTask(database, FILTER_POSTING_TASK_KIND, { postingId }, moment, moment);
}

// It joins the caller's transaction when one is open.
export function saveListingRead(
  database: Database,
  postingId: number,
  found: ListingRead,
  readAt: string,
): void {
  runInTransaction(database, () => {
    database
      .prepare(
        `UPDATE listing
            SET read_status = 'read', reader = ?, is_open = ?, location_text = ?,
                salary_minimum_cents = ?, salary_maximum_cents = ?,
                salary_period = ?, salary_currency = ?, description = ?,
                industry = ?, posted_at = ?, last_error = NULL, read_at = ?
          WHERE posting_id = ?`,
      )
      .run(
        found.reader ?? null,
        openFlag(found.isOpen),
        found.locationText ?? null,
        found.salaryMinimumCents ?? null,
        found.salaryMaximumCents ?? null,
        found.salaryPeriod ?? null,
        found.salaryCurrency ?? null,
        found.description ?? null,
        found.industry ?? null,
        found.postedAt ?? null,
        readAt,
        postingId,
      );
    deleteBoardFits(database, postingId);
    queueFilterPosting(database, postingId, readAt);
  });
}

export function markListingMissing(
  database: Database,
  postingId: number,
  errorText: string,
): void {
  database
    .prepare(
      `UPDATE listing SET read_status = 'missing', last_error = ?
        WHERE posting_id = ?`,
    )
    .run(cutError(errorText), postingId);
}

// A gone page (404 or 410) counts as closed.
export function markListingGone(
  database: Database,
  postingId: number,
  readAt: string,
): void {
  runInTransaction(database, () => {
    database
      .prepare(
        `UPDATE listing
            SET read_status = 'read', reader = NULL, is_open = 0,
                last_error = NULL, read_at = ?
          WHERE posting_id = ?`,
      )
      .run(readAt, postingId);
    queueFilterPosting(database, postingId, readAt);
  });
}

export function queueListingRead(
  database: Database,
  postingId: number,
  runAfter: Date,
  now: Date,
  isBudgetIgnored: boolean = false,
): void {
  queueTask(
    database,
    READ_LISTING_TASK_KIND,
    isBudgetIgnored ? { postingId, ignoreBudget: true } : { postingId },
    runAfter,
    now,
  );
}

type OpenRead = Pick<TaskRow, "id" | "status" | "run_after">;

function findOpenReads(database: Database, postingId: number): OpenRead[] {
  return database
    .prepare(
      `SELECT id, status, run_after FROM task
        WHERE kind = ? AND status IN ('queued', 'running')
          AND json_extract(payload, '$.postingId') = ?
        ORDER BY run_after, id`,
    )
    .all(READ_LISTING_TASK_KIND, postingId) as OpenRead[];
}

// The read runs past the monthly allowance. last_error stays, so
// the job stays in Unverified. A listing that is read or never tried, and one
// with a read due or running, are left as they are.
export function retryListingRead(
  database: Database,
  postingId: number,
  now: Date,
): boolean {
  return runInTransaction(database, () => {
    const listing = findListing(database, postingId);
    if (listing === undefined || !isUnread(listing)) {
      return false;
    }
    const openReads = findOpenReads(database, postingId);
    const nowText = now.toISOString();
    if (
      openReads.some(
        (read) => read.status === "running" || read.run_after <= nowText,
      )
    ) {
      return false;
    }
    if (openReads[0] === undefined) {
      queueListingRead(database, postingId, now, now, true);
    } else {
      database
        .prepare("UPDATE task SET run_after = ?, payload = ? WHERE id = ?")
        .run(
          nowText,
          JSON.stringify({ postingId, ignoreBudget: true }),
          openReads[0].id,
        );
    }
    database
      .prepare(
        "UPDATE listing SET read_status = 'waiting', attempts = 0 WHERE posting_id = ?",
      )
      .run(postingId);
    return true;
  });
}
