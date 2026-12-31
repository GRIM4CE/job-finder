import type { Database } from "@job-finder/database/database-connection";
import {
  insertWaitingListing,
  queueListingRead,
} from "@job-finder/database/listing-queries";
import {
  insertPosting,
  recordPostingSeen,
} from "@job-finder/database/posting-queries";
import {
  findLatestPostingByCanonicalKey,
  isJobPostedAgain,
} from "@job-finder/database/reposted-job-queries";
import { insertSighting } from "@job-finder/database/sighting-queries";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import type { ParsedPosting } from "./alert-parser.ts";

export type ParsedMessage = {
  readonly emailMessageId: number;
  readonly parserName: string;
  readonly receivedAt: string;
  readonly postings: readonly ParsedPosting[];
};

function findOrAddPostingId(
  database: Database,
  posting: ParsedPosting,
  receivedAt: string,
  now: Date,
): number {
  const key = canonicalKey(posting.company, posting.title);
  const existing = findLatestPostingByCanonicalKey(database, key);
  const isNew =
    existing === undefined ||
    isJobPostedAgain(database, {
      canonicalKey: key,
      url: posting.url,
      receivedAt,
    });
  if (isNew) {
    const { id } = insertPosting(database, {
      canonicalKey: key,
      title: posting.title,
      company: posting.company,
      location: posting.location,
      url: posting.url,
      firstSeenAt: receivedAt,
      lastSeenAt: receivedAt,
    });
    insertWaitingListing(database, id, now.toISOString());
    queueListingRead(database, id, now, now);
    return id;
  }
  recordPostingSeen(database, existing.id, receivedAt);
  return existing.id;
}

// It opens no transaction: the caller does, and does every await before it. A
// job that exists and is not posted again has its latest posting's
// seen times moved and gets no new listing or task.
export function recordParsedPostings(
  database: Database,
  parsed: ParsedMessage,
  now: Date = new Date(),
): void {
  for (const posting of parsed.postings) {
    const postingId = findOrAddPostingId(
      database,
      posting,
      parsed.receivedAt,
      now,
    );
    insertSighting(database, {
      postingId,
      emailMessageId: parsed.emailMessageId,
      source: parsed.parserName,
      sourceUrl: posting.url,
      location: posting.location,
      seenAt: parsed.receivedAt,
    });
  }
}
