import { canonicalKey } from "@job-finder/utilities/canonical-key";
import type { Database } from "../database-connection.ts";
import type { BoardSalary, JobBoard } from "./board-job-queries.ts";
import {
  insertWaitingListing,
  type ListingRead,
  saveListingRead,
} from "./listing-queries.ts";
import { insertPosting } from "./posting-queries.ts";
import {
  findLatestPostingByCanonicalKey,
  isJobPostedAgain,
} from "./reposted-job-queries.ts";
import { insertSighting } from "./sighting-queries.ts";
import { DISMISSED_STATUS } from "./saved-job-statuses.ts";

export type BoardPosting = {
  readonly board: JobBoard;
  readonly url: string;
  readonly title: string;
  readonly company: string;
  readonly locationText: string | undefined;
  readonly salary: BoardSalary | undefined;
  readonly description: string | undefined;
  readonly postedAt: string | undefined;
};

function isJobDismissed(database: Database, key: string): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM posting
           JOIN saved_job ON saved_job.posting_id = posting.id
          WHERE posting.canonical_key = ? AND saved_job.status = ?`,
      )
      .get(key, DISMISSED_STATUS) !== undefined
  );
}

// Whether a posting the app has keeps a board's job from being added. A board
// lists an open job under new links, so a dismissed job never comes back from
// one. Any other comes back as one in an alert does.
export function isKnownBoardJob(
  database: Database,
  job: Pick<BoardPosting, "company" | "title" | "url">,
  now: Date,
): boolean {
  const key = canonicalKey(job.company, job.title);
  if (findLatestPostingByCanonicalKey(database, key) === undefined) {
    return false;
  }
  return (
    isJobDismissed(database, key) ||
    !isJobPostedAgain(database, {
      canonicalKey: key,
      url: job.url,
      receivedAt: now.toISOString(),
    })
  );
}

// What the listing of an open job holds when a board gave it, with no reader.
export function boardListingRead(
  job: Pick<
    BoardPosting,
    "locationText" | "salary" | "description" | "postedAt"
  >,
): ListingRead {
  return {
    reader: undefined,
    isOpen: true,
    locationText: job.locationText,
    salaryMinimumCents: job.salary?.minimumCents,
    salaryMaximumCents: job.salary?.maximumCents,
    salaryPeriod: job.salary?.period,
    salaryCurrency: job.salary?.currency,
    description: job.description,
    industry: undefined,
    postedAt: job.postedAt,
  };
}

function saveBoardListing(
  database: Database,
  postingId: number,
  posting: BoardPosting,
  readAt: string,
): void {
  insertWaitingListing(database, postingId, readAt);
  saveListingRead(database, postingId, boardListingRead(posting), readAt);
}

// Adds the posting with its board, its read listing and its sighting, and
// queues its filter. It opens no transaction: the caller does, around this and
// the change of the board job's state. It returns the posting's id.
export function addBoardPosting(
  database: Database,
  posting: BoardPosting,
  now: Date,
): number {
  const addedAt = now.toISOString();
  const { id } = insertPosting(database, {
    canonicalKey: canonicalKey(posting.company, posting.title),
    title: posting.title,
    company: posting.company,
    location: posting.locationText,
    url: posting.url,
    firstSeenAt: addedAt,
    lastSeenAt: addedAt,
    board: posting.board,
  });
  saveBoardListing(database, id, posting, addedAt);
  insertSighting(database, {
    postingId: id,
    emailMessageId: undefined,
    source: posting.board,
    sourceUrl: posting.url,
    location: posting.locationText,
    seenAt: addedAt,
  });
  return id;
}
