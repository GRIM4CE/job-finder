import { keyText } from "@job-finder/utilities/key-text";
import { type Database, runInTransaction } from "../database-connection.ts";
import {
  ignoreBudgetOfRunningTask,
  queuePostingTaskNow,
} from "../mail/task-queries.ts";
import { deleteBoardFits } from "./board-fit-queries.ts";
import {
  postingTextHash,
  queueDeepReadForReplacement,
} from "./deep-read-queries.ts";
import {
  hasFilteredVerdict,
  hasFilterVerdict,
} from "./filter-verdict-queries.ts";
import {
  cutError,
  FILTER_POSTING_TASK_KIND,
  findListing,
  insertWaitingListing,
} from "./listing-queries.ts";
import { findPostingById, type PostingRow } from "./posting-queries.ts";
import { isPostingDismissed, isPostingSaved } from "./saved-job-queries.ts";

// The payload is JSON: {"postingId": <id>, "ignoreBudget": true}. It names no
// link: the one on the posting's row is read.
export const READ_OWNER_LISTING_TASK_KIND = "read_owner_listing";

export type OwnerListingRow = {
  readonly posting_id: number;
  readonly read_status: "waiting" | "read" | "missing" | "typed";
  readonly url: string | null;
  readonly description: string | null;
  // The hash of the description, null without one.
  readonly text_hash: string | null;
  // Null unless the company changed.
  readonly company_key: string | null;
  readonly last_error: string | null;
  readonly updated_at: string;
};

export type NewOwnerListing = {
  readonly postingId: number;
  // Null when it was typed in: the link given before it stays.
  readonly url: string | null;
  readonly title: string;
  readonly company: string;
  readonly description: string;
  readonly readStatus: "typed" | "read";
};

export function findOwnerListing(
  database: Database,
  postingId: number,
): OwnerListingRow | undefined {
  return database
    .prepare("SELECT * FROM owner_listing WHERE posting_id = ?")
    .get(postingId) as OwnerListingRow | undefined;
}

function writeOwnerListing(
  database: Database,
  replacement: NewOwnerListing,
  companyKey: string | null,
  updatedAt: string,
): void {
  database
    .prepare(
      `INSERT INTO owner_listing
         (posting_id, read_status, url, description, text_hash, company_key,
          last_error, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT (posting_id) DO UPDATE
         SET read_status = excluded.read_status,
             url = IFNULL(excluded.url, owner_listing.url),
             description = excluded.description,
             text_hash = excluded.text_hash,
             company_key = excluded.company_key,
             last_error = NULL,
             updated_at = excluded.updated_at`,
    )
    .run(
      replacement.postingId,
      replacement.readStatus,
      replacement.url,
      replacement.description,
      postingTextHash(replacement.description),
      companyKey,
      updatedAt,
    );
}

// A job that was never filtered goes through the filter first, and any other
// straight to the read. Either runs past the monthly allowance.
function queueWhatComesNext(
  database: Database,
  postingId: number,
  now: Date,
): void {
  if (hasFilterVerdict(database, postingId)) {
    // A worker that died after storing them runs that filter again.
    ignoreBudgetOfRunningTask(database, FILTER_POSTING_TASK_KIND, postingId);
    queueDeepReadForReplacement(database, postingId, now);
    return;
  }
  queuePostingTaskNow(database, FILTER_POSTING_TASK_KIND, postingId, now, {
    isBudgetIgnored: true,
  });
}

// Undefined for a job that is saved, dismissed or filtered, and for no posting.
function findPostingToReplace(
  database: Database,
  postingId: number,
): PostingRow | undefined {
  const isDecided =
    isPostingSaved(database, postingId) ||
    isPostingDismissed(database, postingId) ||
    hasFilteredVerdict(database, postingId);
  return isDecided ? undefined : findPostingById(database, postingId);
}

// False, with nothing changed, for a job that is saved, dismissed or filtered,
// and for no posting. canonical_key stays, so later alerts still match.
export function saveOwnerListing(
  database: Database,
  replacement: NewOwnerListing,
  now: Date,
): boolean {
  const { postingId, title, company } = replacement;
  return runInTransaction(database, () => {
    const posting = findPostingToReplace(database, postingId);
    if (posting === undefined) {
      return false;
    }
    const key = keyText(company);
    writeOwnerListing(
      database,
      replacement,
      key === posting.company_key ? null : key,
      now.toISOString(),
    );
    database
      .prepare("UPDATE posting SET title = ?, company = ? WHERE id = ?")
      .run(title, company, postingId);
    if (findListing(database, postingId) === undefined) {
      insertWaitingListing(database, postingId, now.toISOString());
    }
    deleteBoardFits(database, postingId);
    queueWhatComesNext(database, postingId, now);
    return true;
  });
}

// False, with nothing changed, for the jobs saveOwnerListing refuses. An earlier
// description and its time stay, so the job keeps its score until the new text.
export function saveWaitingLink(
  database: Database,
  postingId: number,
  url: string,
  now: Date,
): boolean {
  return runInTransaction(database, () => {
    if (findPostingToReplace(database, postingId) === undefined) {
      return false;
    }
    database
      .prepare(
        `INSERT INTO owner_listing (posting_id, read_status, url, updated_at)
         VALUES (?, 'waiting', ?, ?)
         ON CONFLICT (posting_id) DO UPDATE
           SET read_status = excluded.read_status,
               url = excluded.url,
               last_error = NULL`,
      )
      .run(postingId, url, now.toISOString());
    queuePostingTaskNow(
      database,
      READ_OWNER_LISTING_TASK_KIND,
      postingId,
      now,
      { isBudgetIgnored: true },
    );
    return true;
  });
}

// Only a row still waiting for this link is marked: a text typed or a link given
// since then is left as it is.
export function markOwnerLinkMissing(
  database: Database,
  {
    postingId,
    url,
    errorText,
  }: { postingId: number; url: string; errorText: string },
): void {
  database
    .prepare(
      `UPDATE owner_listing SET read_status = 'missing', last_error = ?
        WHERE posting_id = ? AND read_status = 'waiting' AND url = ?`,
    )
    .run(cutError(errorText), postingId, url);
}
