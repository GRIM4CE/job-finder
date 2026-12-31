import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import {
  markListingMissing,
  READ_LISTING_TASK_KIND,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { saveOwnerListing } from "@job-finder/database/owner-listing-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { hoursAfter, hoursBefore } from "@job-finder/utilities/moments";
import { runTick, type TaskHandlers } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import { addWaitingPosting, NOW } from "./listing-state.ts";
import { FAILURE_STEPS } from "./recording-models.ts";

const SENTENCE =
  "Own the shared components, keep the editor fast on large documents, and write tests for the screens you build. ";
// Repeated until it is long enough to be read.
const SENTENCES = 7;
// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
// Enough hours of retries for every try of every task.
const RETRY_HOURS = 48;

// What the fake model scores a job.
export const NEW_SCORE = { can_do: 91, want_it: 86, worth_applying: 88 };

export const TYPED_TEXT = [
  "Build the design system every screen of the product is made from.",
  "",
  SENTENCE.repeat(SENTENCES).trim(),
].join("\n");

// With a bank, whose home is what a location check asks about.
export function addProfileAndBank(database: Database): number {
  storeBank(database);
  return insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: 15_000_000,
    createdAt: NOW.toISOString(),
  }).id;
}

// Just read, with its filter queued and no verdict.
export function addJustRead(
  database: Database,
  { description = "Build the editor.", hoursOld = 1 } = {},
): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: "Remote, United States",
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description,
      industry: undefined,
      postedAt: hoursBefore(NOW, hoursOld).toISOString(),
    },
    NOW.toISOString(),
  );
  // The listing read that brought it here is done.
  database
    .prepare("DELETE FROM task WHERE kind = ?")
    .run(READ_LISTING_TASK_KIND);
  return postingId;
}

// Read and passed, with no task left.
export function addPassed(
  database: Database,
  listing: { description?: string; hoursOld?: number } = {},
): number {
  const postingId = addJustRead(database, listing);
  database.exec("DELETE FROM task");
  for (const rule of ["closed", "salary", "location"] as const) {
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule,
      outcome: "pass",
      reason: "Passes.",
      createdAt: NOW.toISOString(),
    });
  }
  return postingId;
}

// No page could be read: no other fact, no verdict and no task.
export function addNeverRead(database: Database): number {
  const postingId = addWaitingPosting(database);
  database.exec("DELETE FROM task");
  markListingMissing(database, postingId, "No reader could read the page.");
  return postingId;
}

export function replace(
  database: Database,
  postingId: number,
  description: string = TYPED_TEXT,
  now: Date = NOW,
): void {
  const isSaved = saveOwnerListing(
    database,
    {
      postingId,
      url: null,
      title: "Design Systems Engineer",
      company: "Harbor & Finch",
      description,
      readStatus: "typed",
    },
    now,
  );
  if (!isSaved) {
    throw new Error("the posting was not replaced");
  }
}

export function spendAllowance(database: Database): void {
  recordModelCall(database, {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-5",
    inputTokens: undefined,
    outputTokens: undefined,
    costMicrodollars: ALLOWANCE_MICRODOLLARS,
    postingId: undefined,
    createdAt: NOW.toISOString(),
  });
}

// Every task that is due.
export async function drainTasks(
  database: Database,
  handlers: TaskHandlers,
  now: Date = NOW,
): Promise<void> {
  while ((await runTick(database, now, handlers, FAILURE_STEPS)) !== "idle") {
    // Until nothing is due.
  }
}

// An hour at a time, so that every retry and every lock left comes due.
export async function drainThroughRetries(
  database: Database,
  handlers: TaskHandlers,
): Promise<void> {
  for (let hour = 0; hour <= RETRY_HOURS; hour += 1) {
    await drainTasks(database, handlers, hoursAfter(NOW, hour));
  }
}

export function scoresOf(database: Database) {
  return database
    .prepare("SELECT can_do, want_it, worth_applying FROM score")
    .all()
    .map((row) => ({ ...row }));
}
