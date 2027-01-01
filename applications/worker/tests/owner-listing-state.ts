// A job that passed, made anew for each test, for the tests of the owner's link.
import type { Database } from "@job-finder/database/database-connection";
import {
  READ_OWNER_LISTING_TASK_KIND,
  saveWaitingLink,
} from "@job-finder/database/owner-listing-queries";
import { findPostingById } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { TaskRow } from "@job-finder/database/task-queries";
import type { ListingClient } from "@job-finder/job-posting-client/listing-client";
import { afterEach, beforeEach, vi } from "vitest";
import {
  createReadOwnerListing,
  failReadOwnerListing,
} from "../read-owner-listing-handler.ts";
import { companyClient } from "./company-board-state.ts";
import type { SiteGap } from "../site-gap.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import {
  claudeAnswer,
  claudeStub,
  clientWith,
  fixtureClient,
  JOB_LISTING_ANSWER,
  NO_READER_ADDRESS,
  NOW,
} from "./listing-state.ts";
import { addPassed } from "./replaced-state.ts";

const LINKEDIN_PAGES = "https://www.linkedin.com/jobs/view";
export const REFUSED_LINK = `${LINKEDIN_PAGES}/9000000101/`;
export const NO_DESCRIPTION_LINK = `${LINKEDIN_PAGES}/9000000102/`;

export let database: Database;
export let id: number;

beforeEach(() => {
  database = openTestDatabase();
  id = addPassed(database);
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

export function give(url: string, now: Date = NOW): void {
  if (!saveWaitingLink(database, id, url, now)) {
    throw new Error("the link was not saved");
  }
}

type Options = {
  readonly client?: ListingClient;
  readonly claude?: ReturnType<typeof claudeStub>;
  readonly board?: ReturnType<typeof companyClient>;
  readonly siteGap?: SiteGap;
};

export function handlersWith({
  client = fixtureClient(),
  claude = claudeStub(),
  board = companyClient(),
  siteGap,
}: Options = {}): TaskHandlers {
  return {
    [READ_OWNER_LISTING_TASK_KIND]: createReadOwnerListing({
      client,
      createClaudeClient: claude.createClaudeClient,
      companyBoardClient: board,
      siteGap,
    }),
  };
}

export const STEPS = { [READ_OWNER_LISTING_TASK_KIND]: failReadOwnerListing };

export function tick(handlers: TaskHandlers, now: Date = NOW) {
  return runTick(database, now, handlers, STEPS);
}

export function linkTasks(): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id")
    .all(READ_OWNER_LISTING_TASK_KIND) as TaskRow[];
}

export function jobNow() {
  const posting = findPostingById(database, id);
  return { title: posting?.title, company: posting?.company };
}

export function claudeFor(answer: Record<string, unknown>) {
  return claudeStub(claudeAnswer({ ...JOB_LISTING_ANSWER, ...answer }));
}

// A page no reader in code knows, so Claude reads it.
export function otherPage() {
  return clientWith(
    { [NO_READER_ADDRESS]: { page: "plain.html" } },
    { "plain.html": "<html><body>An invented job page.</body></html>" },
  );
}

// Does something while the page is being fetched, and then answers.
export function fetchingWhile(change: () => void, client = fixtureClient()) {
  return {
    fetchListing: (address: string) => {
      change();
      return client.fetchListing(address);
    },
  };
}
