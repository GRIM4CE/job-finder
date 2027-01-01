import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import type {
  CompanyBoardClient,
  ListedJob,
} from "@job-finder/company-board-client/company-board-client";
import {
  greenhouseAccountOf,
  jobLinkOf,
} from "@job-finder/company-board-client/job-link";
import { listBoardFits } from "@job-finder/database/board-fit-queries";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  JOB_DECIDED_MESSAGE,
  NO_DESCRIPTION_MESSAGE,
  PAGE_GONE_MESSAGE,
} from "@job-finder/database/listing-errors";
import {
  findOwnerListing,
  markOwnerLinkMissing,
  READ_OWNER_LISTING_TASK_KIND,
  saveOwnerListing,
} from "@job-finder/database/owner-listing-queries";
import {
  findPostingById,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import {
  isPostingDismissed,
  isPostingSaved,
} from "@job-finder/database/saved-job-queries";
import { hasOpenPostingTask } from "@job-finder/database/task-queries";
import type { ListingClient } from "@job-finder/job-posting-client/listing-client";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { readListing } from "@job-finder/job-posting-client/read-listing";
import { errorMessage } from "@job-finder/utilities/error-message";
import {
  type PostingTask,
  queuedPostingId,
  readPostingTask,
} from "./posting-task.ts";
import { readWithClaude } from "./read-listing-handler.ts";
import type { SiteGap } from "./site-gap.ts";

type ReadOwnerListingDependencies = {
  readonly client: ListingClient;
  readonly createClaudeClient: ClaudeClientFactory;
  readonly companyBoardClient: CompanyBoardClient;
  readonly siteGap?: SiteGap;
};

type LinkedPage =
  | {
      readonly kind: "listing";
      readonly description: string;
      readonly title: string | undefined;
      readonly company: string | undefined;
    }
  | { readonly kind: "failed"; readonly errorText: string };

function failed(errorText: string): LinkedPage {
  return { kind: "failed", errorText };
}

// A page that is no job posting has no description either.
function linkedPageOf(details: ListingDetails | undefined): LinkedPage {
  if (details?.description === undefined) {
    return failed(NO_DESCRIPTION_MESSAGE);
  }
  const { description, title, company } = details;
  return { kind: "listing", description, title, company };
}

function isAwaitingLink(
  database: Database,
  postingId: number,
  url: string,
): boolean {
  const row = findOwnerListing(database, postingId);
  return row?.read_status === "waiting" && row.url === url;
}

// The link of a row that waits. A job saved or dismissed since the link was
// given is not fetched for, and its row ends as missing.
function linkToFetch(
  database: Database,
  postingId: number,
): string | undefined {
  const row = findOwnerListing(database, postingId);
  if (row?.read_status !== "waiting" || row.url === null) {
    return undefined;
  }
  if (
    isPostingSaved(database, postingId) ||
    isPostingDismissed(database, postingId)
  ) {
    markOwnerLinkMissing(database, {
      postingId,
      url: row.url,
      errorText: JOB_DECIDED_MESSAGE,
    });
    return undefined;
  }
  return row.url;
}

// A Greenhouse job shown on a company's own site names no account in its link,
// so its board cannot be asked.
function hostedJobOf(posting: PostingRow, url: string): ListedJob | undefined {
  const link = jobLinkOf(url, posting.company);
  const company =
    link?.board === "greenhouse" ? greenhouseAccountOf(url) : posting.company;
  return link === undefined || company === undefined
    ? undefined
    : {
        url,
        title: posting.title,
        company,
        locationText: posting.location ?? undefined,
      };
}

// What a company's board is asked with: the kept row with this link, or else the
// link itself where it is a job on a board's own site. Undefined for any other
// link, which is read as a page.
function listedJobOf(
  database: Database,
  postingId: number,
  url: string,
): ListedJob | undefined {
  const fit = listBoardFits(database, postingId).find((row) => row.url === url);
  if (fit !== undefined) {
    const { title, company, location } = fit;
    return { url, title, company, locationText: location ?? undefined };
  }
  const posting = findPostingById(database, postingId);
  return posting === undefined ? undefined : hostedJobOf(posting, url);
}

// The board's answer is untrusted text, as a page is, and it is asked once. The
// job keeps its own title and company.
async function readBoardListing(
  client: CompanyBoardClient,
  listed: ListedJob,
): Promise<LinkedPage> {
  try {
    const answer = await client.readJob(listed);
    return answer === "gone"
      ? failed(PAGE_GONE_MESSAGE)
      : {
          kind: "listing",
          description: answer.description,
          title: undefined,
          company: undefined,
        };
  } catch (error) {
    return failed(errorMessage(error));
  }
}

// As an alert's listing is read: by the reader in code, and else by Claude, past
// the budget. It tries once. Undefined when the wait ended before Claude's call.
async function readLinkedPage(
  database: Database,
  task: PostingTask,
  url: string,
  settings: ReadOwnerListingDependencies & { readonly now: Date },
): Promise<LinkedPage | undefined> {
  const { client, createClaudeClient, siteGap, now } = settings;
  siteGap?.recordAsked(url);
  const fetched = await client.fetchListing(url, now);
  siteGap?.recordAnswer(url, fetched);
  if (fetched.kind !== "page") {
    return failed(fetched.kind === "gone" ? PAGE_GONE_MESSAGE : fetched.reason);
  }
  const details = readListing(url, fetched.html, now);
  if (details !== undefined) {
    return linkedPageOf(details);
  }
  if (!isAwaitingLink(database, task.postingId, url)) {
    return undefined;
  }
  const result = await readWithClaude(
    database,
    task,
    { address: url, html: fetched.html },
    { now, createClaudeClient },
  );
  return result.kind === "details"
    ? linkedPageOf(result.details)
    : failed(errorMessage(result.error));
}

// A title or company the page does not state stays as the job has it. False for
// a job that was saved or dismissed during the read.
function savePage(
  database: Database,
  postingId: number,
  url: string,
  page: Extract<LinkedPage, { kind: "listing" }>,
  now: Date,
): boolean {
  const posting = findPostingById(database, postingId);
  return (
    posting !== undefined &&
    saveOwnerListing(
      database,
      {
        postingId,
        url,
        title: page.title ?? posting.title,
        company: page.company ?? posting.company,
        description: page.description,
        readStatus: "read",
      },
      now,
    )
  );
}

// The row is checked in the transaction that writes, so a text typed or a link
// given during the read is never written over.
function storeLinkedPage(
  database: Database,
  postingId: number,
  url: string,
  page: LinkedPage,
  now: Date,
): void {
  runInTransaction(database, () => {
    const isSaved =
      page.kind === "listing" &&
      isAwaitingLink(database, postingId, url) &&
      savePage(database, postingId, url, page, now);
    if (!isSaved) {
      markOwnerLinkMissing(database, {
        postingId,
        url,
        errorText:
          page.kind === "failed" ? page.errorText : JOB_DECIDED_MESSAGE,
      });
    }
  });
}

// A job on a company's board is read from the board, and any other link from
// its page. Both are untrusted input and only read as data. Every await comes
// before a transaction, which is synchronous.
export function createReadOwnerListing(
  dependencies: ReadOwnerListingDependencies,
) {
  return async function readOwnerListingTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const task = readPostingTask(payload, READ_OWNER_LISTING_TASK_KIND);
    const url = runInTransaction(database, () =>
      linkToFetch(database, task.postingId),
    );
    if (url === undefined) {
      return;
    }
    const listed = listedJobOf(database, task.postingId, url);
    const page =
      listed === undefined
        ? await readLinkedPage(database, task, url, { ...dependencies, now })
        : await readBoardListing(dependencies.companyBoardClient, listed);
    if (page !== undefined) {
      storeLinkedPage(database, task.postingId, url, page, now);
    }
  };
}

export function addressOfOwnerRead(
  database: Database,
  payloadJson: string,
): string | null {
  const postingId = queuedPostingId(payloadJson, READ_OWNER_LISTING_TASK_KIND);
  return postingId === undefined
    ? null
    : (findOwnerListing(database, postingId)?.url ?? null);
}

// A row still waiting becomes missing, so the page never says "Reading" for
// good, unless the task of a second link is open to end the wait.
export function failReadOwnerListing(
  database: Database,
  _now: Date,
  payload: unknown,
  errorText: string,
): void {
  const { postingId } = readPostingTask(payload, READ_OWNER_LISTING_TASK_KIND);
  const url = findOwnerListing(database, postingId)?.url ?? null;
  if (
    url !== null &&
    !hasOpenPostingTask(database, READ_OWNER_LISTING_TASK_KIND, postingId)
  ) {
    markOwnerLinkMissing(database, { postingId, url, errorText });
  }
}
