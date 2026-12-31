// What Improve your resume shows of the profile's filters: the rows, from the
// newest set that is ready, and what is still to work out (record 0180).
import type { Database } from "@job-finder/database/database-connection";
import type { CountedPosting } from "@job-finder/database/posting-ask-queries";
import {
  filtersOf,
  findFilterSetToStore,
  findNewestFilterSet,
  findNewestReadyFilterSet,
  hasFilterSortingLeft,
  listFilterMatches,
  matchesOf,
} from "@job-finder/database/profile-filter-queries";
import { hasOpenProfileFilterTask } from "@job-finder/database/profile-filter-task";
import type { MissingState } from "./missing-line";
import { type ShownFilter, shownFiltersOf } from "./profile-filters";

export type FilterState = {
  readonly filters: readonly ShownFilter[];
  // Undefined with no line.
  readonly line: MissingState | undefined;
};

// None with both lists emptied, even before the empty set is stored.
function rowFiltersOf(
  database: Database,
  countedPostingIds: readonly number[],
): ShownFilter[] {
  const ready = findNewestReadyFilterSet(database);
  if (
    ready === undefined ||
    findFilterSetToStore(database)?.filters.length === 0
  ) {
    return [];
  }
  const numbers = new Map(
    listFilterMatches(database, ready.id).map((match) => [
      match.posting_id,
      matchesOf(match),
    ]),
  );
  return shownFiltersOf(filtersOf(ready), numbers, countedPostingIds);
}

// Being worked out while the newest profile version has no set that is ready and
// a task is queued or running, and failed when work is left and none is.
function lineOf(
  database: Database,
  counted: readonly CountedPosting[],
): MissingState | undefined {
  if (!hasOpenProfileFilterTask(database)) {
    return hasFilterSortingLeft(database, counted) ? "failed" : undefined;
  }
  const newest = findNewestFilterSet(database);
  const isReady =
    findFilterSetToStore(database) === undefined && newest?.ready_at !== null;
  return isReady ? undefined : "being_made";
}

export function readFilterState(
  database: Database,
  counted: readonly CountedPosting[],
): FilterState {
  return {
    filters: rowFiltersOf(
      database,
      counted.map(({ id }) => id),
    ),
    line: lineOf(database, counted),
  };
}
