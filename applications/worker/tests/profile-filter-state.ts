// The counted jobs, profile versions and fake models of the tests of the sorting
// under the profile's filters.
import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import type { Database } from "@job-finder/database/database-connection";
import {
  insertDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { insertWaitingListing } from "@job-finder/database/listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import {
  findNewestFilterSet,
  listFilterMatches,
} from "@job-finder/database/profile-filter-queries";
import { SORT_BY_PROFILE_FILTERS_TASK_KIND } from "@job-finder/database/profile-filter-task";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  changeSavedJobStatus,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { createSortByProfileFilters } from "../sort-by-profile-filters-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { DAILY_CAP_DOLLARS, NOW } from "./listing-state.ts";

export const AT = NOW.toISOString();
export const TEXT = "Build the frontend of an invented health product.";
const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};
export const PICKS = {
  rolesWanted: ["Frontend", "Design systems"],
  industriesPreferred: ["Health"],
};

// The fake model, with the posting of each call in order, and the postings whose
// calls fail.
export function recordingSorter() {
  const calls: number[] = [];
  const failing = new Set<number>();
  const createClaudeClient = (
    context: ClaudeClient["context"],
  ): ClaudeClient => {
    const fake = createFakeClaudeClient(context);
    const postingId = context.postingId ?? 0;
    return {
      context,
      messages: {
        create(params, details) {
          calls.push(postingId);
          return failing.has(postingId)
            ? Promise.reject(new Error("The service is down."))
            : fake.messages.create(params, details);
        },
      },
    };
  };
  const handlers: TaskHandlers = {
    [SORT_BY_PROFILE_FILTERS_TASK_KIND]: createSortByProfileFilters({
      createClaudeClient,
      dailyCapDollars: DAILY_CAP_DOLLARS,
    }),
  };
  return { calls, failing, handlers };
}

export function addVersion(
  database: Database,
  picks: Partial<ProfilePicks> | undefined,
  minimumSalaryCents?: number,
): void {
  insertProfileVersion(database, {
    body: "What I want",
    minimumSalaryCents,
    picks: picks === undefined ? undefined : { ...NO_PICKS, ...picks },
    createdAt: AT,
  });
}

export function addPosting(database: Database, description = TEXT): number {
  const { id } = insertPosting(database, {
    canonicalKey: `posting-${String(Math.random())}`,
    title: "Engineer",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: AT,
    lastSeenAt: AT,
  });
  insertWaitingListing(database, id, AT);
  database
    .prepare(
      "UPDATE listing SET read_status = 'read', description = ? WHERE posting_id = ?",
    )
    .run(description, id);
  return id;
}

export function readPosting(
  database: Database,
  postingId: number,
  description = TEXT,
): void {
  insertDeepRead(database, {
    state: "done",
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: postingTextHash(description),
    createdAt: AT,
    isAiFocused: false,
    knockouts: [],
    instructions: [],
    asks: [],
  });
}

// A saved job with its read done, which the page counts.
export function addCounted(database: Database, description = TEXT): number {
  const id = addPosting(database, description);
  insertSavedJob(database, id, AT);
  readPosting(database, id, description);
  return id;
}

export const addMany = (database: Database, count: number): number[] =>
  Array.from({ length: count }, () => addCounted(database));

export function dismiss(database: Database, postingId: number): void {
  const { id } = database
    .prepare("SELECT id FROM saved_job WHERE posting_id = ?")
    .get(postingId) as { id: number };
  changeSavedJobStatus(database, {
    savedJobId: id,
    postingId,
    status: "dismissed",
    at: AT,
    recordedAt: AT,
  });
}

export const sortTasks = (database: Database) =>
  database
    .prepare(
      "SELECT status, attempts, payload FROM task WHERE kind = ? ORDER BY id",
    )
    .all(SORT_BY_PROFILE_FILTERS_TASK_KIND)
    .map((row) => ({ ...row }));

export function newestSet(database: Database) {
  const set = findNewestFilterSet(database);
  if (set === undefined) {
    throw new Error("No set is stored.");
  }
  return set;
}

export const sortedIds = (database: Database): number[] =>
  listFilterMatches(database, newestSet(database).id)
    .map((match) => match.posting_id)
    .sort((left, right) => left - right);
