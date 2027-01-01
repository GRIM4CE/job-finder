import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  countListingFetch,
  findListing,
  type ListingRead,
  markListingGone,
  markListingMissing,
  queueListingRead,
  READ_LISTING_TASK_KIND,
  recordListingError,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import {
  NO_ADDRESS_MESSAGE,
  NO_LISTING_MESSAGE,
  OVER_BUDGET_SKIP_MESSAGE,
} from "@job-finder/database/listing-errors";
import {
  insertListingTry,
  type NewListingTry,
} from "@job-finder/database/listing-try-queries";
import { hasOwnerText } from "@job-finder/database/owner-text-rules";
import { findPostingById } from "@job-finder/database/posting-queries";
import { isPostingDismissed } from "@job-finder/database/saved-job-queries";
import { readListingWithClaude } from "@job-finder/job-posting-client/claude-listing";
import type {
  FetchedListing,
  ListingClient,
} from "@job-finder/job-posting-client/listing-client";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { listingPageText } from "@job-finder/job-posting-client/listing-page-text";
import {
  readerNameFor,
  readListing,
} from "@job-finder/job-posting-client/read-listing";
import { UnusableAnswerError } from "@job-finder/anthropic-client/ask-claude";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import { errorMessage } from "@job-finder/utilities/error-message";
import { isWebAddress } from "@job-finder/utilities/web-address";
import { LAST_TRY, nextTryAt } from "./listing-retries.ts";
import {
  type PostingTask,
  queuedPostingId,
  readPostingTask,
} from "./posting-task.ts";
import { type SiteGap, siteOf } from "./site-gap.ts";

type ReadListingDependencies = {
  readonly client: ListingClient;
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
  readonly siteGap?: SiteGap;
};

// Claude's call is left to the caller: it must not be made inside the
// transaction.
type PageOutcome =
  | { readonly kind: "done" }
  | { readonly kind: "claude"; readonly html: string };

const DONE: PageOutcome = { kind: "done" };

const UNUSABLE_ANSWER_MESSAGE = "Claude's answer could not be used.";

function toListingRead(details: ListingDetails, reader: ListingRead["reader"]) {
  return {
    reader,
    isOpen: details.isOpen,
    locationText: details.locationText,
    salaryMinimumCents: details.salary?.minimumCents,
    salaryMaximumCents: details.salary?.maximumCents,
    salaryPeriod: details.salary?.period,
    salaryCurrency: details.salary?.currency,
    description: details.description,
    industry: details.industry,
    postedAt: details.postedAt?.toISOString(),
  } satisfies ListingRead;
}

// The new task carries the same ignoreBudget as the one that failed.
function recordFailedTry(
  database: Database,
  task: PostingTask,
  tries: number,
  failure: { readonly reason: string; readonly retryAfter: Date | undefined },
  now: Date,
): void {
  if (tries >= LAST_TRY) {
    markListingMissing(database, task.postingId, failure.reason);
    return;
  }
  recordListingError(database, task.postingId, failure.reason);
  queueListingRead(
    database,
    task.postingId,
    nextTryAt(tries, failure.retryAfter, now),
    now,
    task.isBudgetIgnored,
  );
}

type TryEnding = Omit<NewListingTry, "postingId" | "site" | "triedAt">;

// Called in the transaction that writes how the try ended to the listing.
function keepTry(
  database: Database,
  task: PostingTask,
  address: string,
  ending: TryEnding,
  now: Date,
): void {
  insertListingTry(database, {
    postingId: task.postingId,
    // The address was checked to be a web address, so it has a site.
    site: siteOf(address) as string,
    triedAt: now.toISOString(),
    ...ending,
  });
}

// Over the monthly allowance the listing is missing with no call and no cost
// row.
function recordPage(
  database: Database,
  task: PostingTask,
  page: { readonly address: string; readonly html: string },
  settings: { readonly now: Date; readonly dailyCapDollars: number },
): PageOutcome {
  const { now, dailyCapDollars } = settings;
  const tryNumber = countListingFetch(database, task.postingId);
  const keep = (outcome: TryEnding["outcome"]) => {
    keepTry(database, task, page.address, { tryNumber, outcome }, now);
  };
  const details = readListing(page.address, page.html, now);
  const reader = readerNameFor(page.address);
  if (details !== undefined && reader !== undefined) {
    saveListingRead(
      database,
      task.postingId,
      toListingRead(details, reader),
      now.toISOString(),
    );
    keep("read");
    return DONE;
  }
  if (
    isCallOverBudget(database, now, {
      isBudgetIgnored: task.isBudgetIgnored,
      dailyCapDollars,
    })
  ) {
    markListingMissing(database, task.postingId, OVER_BUDGET_SKIP_MESSAGE);
    keep("failed");
    return DONE;
  }
  return { kind: "claude", html: page.html };
}

// No status means no answer came.
function refusalEnding(
  fetched: Extract<FetchedListing, { kind: "refused" }>,
  tryNumber: number,
): TryEnding {
  return fetched.status === undefined
    ? { tryNumber, outcome: "failed" }
    : {
        tryNumber,
        outcome: "refused",
        status: fetched.status,
        answerBytes: fetched.answerBytes,
        retryAfter: fetched.retryAfter?.toISOString(),
      };
}

function recordFetched(
  database: Database,
  task: PostingTask,
  address: string,
  fetched: FetchedListing,
  settings: { readonly now: Date; readonly dailyCapDollars: number },
): PageOutcome {
  const { now } = settings;
  if (fetched.kind === "page") {
    return recordPage(
      database,
      task,
      { address, html: fetched.html },
      settings,
    );
  }
  const tryNumber = countListingFetch(database, task.postingId);
  if (fetched.kind === "gone") {
    markListingGone(database, task.postingId, now.toISOString());
    keepTry(database, task, address, { tryNumber, outcome: "gone" }, now);
  } else {
    const { reason, retryAfter } = fetched;
    recordFailedTry(database, task, tryNumber, { reason, retryAfter }, now);
    const ending = refusalEnding(fetched, tryNumber);
    keepTry(database, task, address, ending, now);
  }
  return DONE;
}

// Undefined details mean the page is no job listing.
type ClaudeResult =
  | { readonly kind: "details"; readonly details: ListingDetails | undefined }
  | { readonly kind: "error"; readonly error: unknown };

// Never call it inside a transaction: it waits on the network.
export async function readWithClaude(
  database: Database,
  task: PostingTask,
  page: { readonly address: string; readonly html: string },
  settings: {
    readonly now: Date;
    readonly createClaudeClient: ClaudeClientFactory;
  },
): Promise<ClaudeResult> {
  try {
    const client = settings.createClaudeClient({
      database,
      now: settings.now,
      postingId: task.postingId,
    });
    const details = await readListingWithClaude(
      client,
      page.address,
      listingPageText(page.html),
    );
    return { kind: "details", details };
  } catch (error) {
    return { kind: "error", error };
  }
}

// A page that is no job listing and an answer that cannot be used are missing
// at once; any other error is tried again on the schedule of a refused page.
function recordClaudeResult(
  database: Database,
  task: PostingTask,
  address: string,
  result: ClaudeResult,
  now: Date,
): void {
  const tryNumber = findListing(database, task.postingId)?.attempts ?? 0;
  let outcome: TryEnding["outcome"] = "failed";
  if (result.kind === "details" && result.details !== undefined) {
    saveListingRead(
      database,
      task.postingId,
      toListingRead(result.details, "claude"),
      now.toISOString(),
    );
    outcome = "read";
  } else if (result.kind === "details") {
    markListingMissing(database, task.postingId, NO_LISTING_MESSAGE);
  } else if (result.error instanceof UnusableAnswerError) {
    markListingMissing(database, task.postingId, UNUSABLE_ANSWER_MESSAGE);
  } else {
    recordFailedTry(
      database,
      task,
      tryNumber,
      { reason: errorMessage(result.error), retryAfter: undefined },
      now,
    );
  }
  keepTry(database, task, address, { tryNumber, outcome }, now);
}

// A posting whose text the owner typed is left alone: theirs is the one in use.
function isAwaitingRead(database: Database, postingId: number): boolean {
  return (
    !hasOwnerText(database, postingId) &&
    findListing(database, postingId)?.read_status === "waiting"
  );
}

// A dismissed posting is left alone. A waiting listing with no address is made
// missing here, with no fetch.
function addressToFetch(
  database: Database,
  postingId: number,
): string | undefined {
  if (
    isPostingDismissed(database, postingId) ||
    !isAwaitingRead(database, postingId)
  ) {
    return undefined;
  }
  const url = findPostingById(database, postingId)?.url ?? null;
  if (!isWebAddress(url)) {
    markListingMissing(database, postingId, NO_ADDRESS_MESSAGE);
    return undefined;
  }
  return url;
}

// The listing is checked again before anything is written, so a read that ended
// while Claude was answering is not stored twice.
async function readAndRecordWithClaude(
  database: Database,
  task: PostingTask,
  page: { readonly address: string; readonly html: string },
  settings: {
    readonly now: Date;
    readonly createClaudeClient: ClaudeClientFactory;
  },
): Promise<void> {
  const result = await readWithClaude(database, task, page, settings);
  runInTransaction(database, () => {
    if (isAwaitingRead(database, task.postingId)) {
      recordClaudeResult(database, task, page.address, result, settings.now);
    }
  });
}

// The page is untrusted input and only read as data. A refusal is
// not an error: the listing stays waiting for a later task. Every await comes
// before a transaction, which is synchronous.
export function createReadListing({
  client,
  createClaudeClient,
  dailyCapDollars,
  siteGap,
}: ReadListingDependencies) {
  return async function readListingTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const task = readPostingTask(payload, READ_LISTING_TASK_KIND);
    const address = runInTransaction(database, () =>
      addressToFetch(database, task.postingId),
    );
    if (address === undefined) {
      return;
    }
    siteGap?.recordAsked(address);
    const fetched = await client.fetchListing(address, now);
    siteGap?.recordAnswer(address, fetched);
    const outcome = runInTransaction(database, () =>
      isAwaitingRead(database, task.postingId)
        ? recordFetched(database, task, address, fetched, {
            now,
            dailyCapDollars,
          })
        : DONE,
    );
    if (outcome.kind === "claude") {
      await readAndRecordWithClaude(
        database,
        task,
        { address, html: outcome.html },
        { now, createClaudeClient },
      );
    }
  };
}

export function addressOfRead(
  database: Database,
  payloadJson: string,
): string | null {
  const postingId = queuedPostingId(payloadJson, READ_LISTING_TASK_KIND);
  return postingId === undefined
    ? null
    : (findPostingById(database, postingId)?.url ?? null);
}

// A listing still waiting becomes missing, so the posting shows in Unverified
// instead of in no view. Running it twice changes nothing.
export function failReadListing(
  database: Database,
  _now: Date,
  payload: unknown,
  errorMessage: string,
): void {
  const task = readPostingTask(payload, READ_LISTING_TASK_KIND);
  if (isAwaitingRead(database, task.postingId)) {
    markListingMissing(database, task.postingId, errorMessage);
  }
}
