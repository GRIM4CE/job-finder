import { type Database, runInTransaction } from "../database-connection.ts";
import { queueTask } from "../mail/task-queries.ts";
import { FIND_ON_COMPANY_BOARDS_TASK_KIND } from "./board-lookup-queries.ts";
import {
  FILTER_POSTING_TASK_KIND,
  insertWaitingListing,
  queueListingRead,
  READ_LISTING_TASK_KIND,
} from "./listing-queries.ts";
import { hasOwnerTextSql } from "./owner-text-rules.ts";

type PostingId = { readonly id: number };

// A task that waits for its next try is open too.
const HAS_OPEN_TASK = `EXISTS (
  SELECT 1 FROM task
   WHERE task.kind = ? AND task.status IN ('queued', 'running')
     AND json_extract(task.payload, '$.postingId') = posting.id)`;

const WITHOUT_LISTING = `SELECT posting.id FROM posting
  WHERE posting.id NOT IN (SELECT posting_id FROM saved_job)
    AND posting.id NOT IN (SELECT posting_id FROM listing)
  ORDER BY posting.id`;

// A listing with no try and no error is left to an open look-up task, which
// looks on companies' boards before any read.
const LEFT_TO_LOOKUP = `(listing.attempts = 0 AND listing.last_error IS NULL
  AND EXISTS (
    SELECT 1 FROM task
     WHERE task.kind = ? AND task.status IN ('queued', 'running')))`;

const WAITING_WITHOUT_READ = `SELECT posting.id FROM posting
  JOIN listing ON listing.posting_id = posting.id
  WHERE posting.id NOT IN (SELECT posting_id FROM saved_job)
    AND listing.read_status = 'waiting'
    AND NOT ${hasOwnerTextSql("posting.id")}
    AND NOT ${HAS_OPEN_TASK}
    AND NOT ${LEFT_TO_LOOKUP}
  ORDER BY posting.id`;

const TEXT_WITHOUT_FILTER = `SELECT posting.id,
    ${hasOwnerTextSql("posting.id")} AS has_owner_text FROM posting
  JOIN listing ON listing.posting_id = posting.id
  WHERE posting.id NOT IN (SELECT posting_id FROM saved_job)
    AND (listing.read_status = 'read' OR ${hasOwnerTextSql("posting.id")})
    AND NOT EXISTS (
      SELECT 1 FROM filter_verdict WHERE filter_verdict.posting_id = posting.id)
    AND NOT ${HAS_OPEN_TASK}
  ORDER BY posting.id`;

function idsOf(
  database: Database,
  sql: string,
  ...parameters: string[]
): number[] {
  return (database.prepare(sql).all(...parameters) as PostingId[]).map(
    ({ id }) => id,
  );
}

// A replaced posting's filter runs past the monthly allowance, as the one the
// save queued does.
function queueMissingFilters(database: Database, now: Date): number {
  const postings = database
    .prepare(TEXT_WITHOUT_FILTER)
    .all(FILTER_POSTING_TASK_KIND) as (PostingId & {
    has_owner_text: 0 | 1;
  })[];
  for (const { id: postingId, has_owner_text: hasOwnerText } of postings) {
    const payload =
      hasOwnerText === 1 ? { postingId, ignoreBudget: true } : { postingId };
    queueTask(database, FILTER_POSTING_TASK_KIND, payload, now, now);
  }
  return postings.length;
}

// Queues the missing step for each posting held out of New with nothing queued
// to move it on. A posting with an open task is skipped, so a second call
// adds nothing. It returns how many it queued.
export function queueStuckPostings(database: Database, now: Date): number {
  return runInTransaction(database, () => {
    const withoutListing = idsOf(database, WITHOUT_LISTING);
    const toRead = [
      ...withoutListing,
      ...idsOf(
        database,
        WAITING_WITHOUT_READ,
        READ_LISTING_TASK_KIND,
        FIND_ON_COMPANY_BOARDS_TASK_KIND,
      ),
    ];
    for (const postingId of withoutListing) {
      insertWaitingListing(database, postingId, now.toISOString());
    }
    for (const postingId of toRead) {
      queueListingRead(database, postingId, now, now);
    }
    return toRead.length + queueMissingFilters(database, now);
  });
}
