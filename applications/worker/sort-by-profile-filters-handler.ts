// The sorting of the counted jobs under the profile's filters: the task that
// does it, and its queueing at start (record 0180).
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import type { Database } from "@job-finder/database/database-connection";
import type { CountedPosting } from "@job-finder/database/posting-ask-queries";
import {
  filtersOf,
  findFilterSetToStore,
  findNewestFilterSet,
  hasFilterSortingLeft,
  insertFilterSet,
  listUnsortedPostings,
  markFilterSetReady,
  type ProfileFilterSetRow,
  saveFilterMatch,
} from "@job-finder/database/profile-filter-queries";
import { queueProfileFilterTask } from "@job-finder/database/profile-filter-task";
import { sortPostingUnderFilters } from "@job-finder/posting-reading/profile-filters";
import { isBudgetIgnoredBy } from "./posting-task.ts";
import type { TaskHandler } from "./tick.ts";

export const POSTINGS_PER_RUN = 25;
export const FAILURES_PER_RUN = 5;

type SortDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

type Run = SortDependencies & {
  readonly database: Database;
  readonly now: Date;
  readonly filterSet: ProfileFilterSetRow;
  readonly isBudgetIgnored: boolean;
};

// Queues the task when there is a set to store or something to sort, and says
// so.
export function queueMissingFilterSorting(
  database: Database,
  now: Date,
): boolean {
  if (!hasFilterSortingLeft(database)) {
    return false;
  }
  queueProfileFilterTask(database, now, { isBudgetIgnored: false });
  return true;
}

function markReadyWhenSorted(
  database: Database,
  filterSet: ProfileFilterSetRow,
  now: Date,
): void {
  if (listUnsortedPostings(database, filterSet).length === 0) {
    markFilterSetReady(database, filterSet.id, now);
  }
}

// The newest set, after a new one is stored where the newest profile version
// needs it. The one before is first marked ready where nothing is left under it.
function currentFilterSet(
  database: Database,
  now: Date,
): ProfileFilterSetRow | undefined {
  const newest = findNewestFilterSet(database);
  if (newest !== undefined) {
    markReadyWhenSorted(database, newest, now);
  }
  const needed = findFilterSetToStore(database);
  return needed === undefined
    ? findNewestFilterSet(database)
    : insertFilterSet(database, needed, now);
}

async function sortPosting(run: Run, posting: CountedPosting): Promise<void> {
  const { database, now, filterSet, createClaudeClient } = run;
  const matches = await sortPostingUnderFilters(
    createClaudeClient({ database, now, postingId: posting.id }),
    filtersOf(filterSet),
    posting,
  );
  saveFilterMatch(
    database,
    {
      filterSetId: filterSet.id,
      postingId: posting.id,
      text: posting.description,
      matches,
    },
    now,
  );
}

// A posting that fails is passed over for the next one. The run throws at the
// fifth, or at its end when any failed, so that the tick tries again. A run that
// has stored its share queues the rest, and one over the budget leaves it.
async function sortUnsorted(run: Run): Promise<void> {
  const { database, now, filterSet, isBudgetIgnored } = run;
  let storedCount = 0;
  const failures: unknown[] = [];
  for (const posting of listUnsortedPostings(database, filterSet)) {
    if (storedCount === POSTINGS_PER_RUN) {
      queueProfileFilterTask(database, now, { isBudgetIgnored });
      return;
    }
    if (isCallOverBudget(database, now, run)) {
      return;
    }
    try {
      await sortPosting(run, posting);
      storedCount += 1;
    } catch (error) {
      if (failures.push(error) === FAILURES_PER_RUN) {
        throw error;
      }
    }
  }
  if (failures.length > 0) {
    throw failures[0];
  }
  markReadyWhenSorted(database, filterSet, now);
}

export function createSortByProfileFilters(
  dependencies: SortDependencies,
): TaskHandler {
  return async (database, now, payload) => {
    const filterSet = currentFilterSet(database, now);
    if (filterSet !== undefined) {
      await sortUnsorted({
        ...dependencies,
        database,
        now,
        filterSet,
        isBudgetIgnored: isBudgetIgnoredBy(payload),
      });
    }
  };
}
