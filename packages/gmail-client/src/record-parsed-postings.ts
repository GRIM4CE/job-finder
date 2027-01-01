import { FIND_ON_COMPANY_BOARDS_TASK_KIND } from "@job-finder/database/board-lookup-queries";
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
import { queueOneTask } from "@job-finder/database/task-queries";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import type { ParsedPosting } from "./alert-parser.ts";
import { LINKEDIN_ALERT_PARSER_NAME } from "./alert-parsers.ts";

export type ParsedMessage = {
  readonly emailMessageId: number;
  readonly parserName: string;
  readonly receivedAt: string;
  readonly postings: readonly ParsedPosting[];
};

// A LinkedIn alert's job is looked for on companies' boards before LinkedIn is
// asked for its page. One queued look-up serves every such job.
function queueFirstRead(
  database: Database,
  postingId: number,
  parserName: string,
  now: Date,
): void {
  if (parserName === LINKEDIN_ALERT_PARSER_NAME) {
    queueOneTask(database, FIND_ON_COMPANY_BOARDS_TASK_KIND, now, {
      isBudgetIgnored: false,
    });
  } else {
    queueListingRead(database, postingId, now, now);
  }
}

function findOrAddPostingId(
  database: Database,
  posting: ParsedPosting,
  { parserName, receivedAt }: ParsedMessage,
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
    queueFirstRead(database, id, parserName, now);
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
    const postingId = findOrAddPostingId(database, posting, parsed, now);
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
