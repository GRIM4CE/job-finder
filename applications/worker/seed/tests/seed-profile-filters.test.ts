import { listCountedPostings } from "@job-finder/database/posting-ask-queries";
import {
  filtersOf,
  findFilterSetToStore,
  findNewestReadyFilterSet,
  listFilterMatches,
  listUnsortedPostings,
  matchesOf,
} from "@job-finder/database/profile-filter-queries";
import { hasOpenProfileFilterTask } from "@job-finder/database/profile-filter-task";
import type { Database } from "@job-finder/database/database-connection";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
} from "./seeded-database.ts";

// The page hides a filter with fewer counted jobs than this.
const LEAST_SHOWN_JOBS = 10;

let database: Database;
let close: () => void;

beforeAll(async () => {
  ({ database, close } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

it("gives Improve your resume two filters in each row and hides one, with every counted job sorted", () => {
  const set = findNewestReadyFilterSet(database);
  if (set === undefined) {
    throw new Error("The seed has no filters ready.");
  }
  const countedIds = new Set(listCountedPostings(database).map(({ id }) => id));
  const matches = listFilterMatches(database, set.id)
    .filter((match) => countedIds.has(match.posting_id))
    .map(matchesOf);
  const shown = filtersOf(set).map(({ row, name }, index) => ({
    row,
    name,
    isShown:
      matches.filter((numbers) => numbers.includes(index + 1)).length >=
      LEAST_SHOWN_JOBS,
  }));

  expect(shown).toEqual([
    { row: "kind", name: "Frontend", isShown: true },
    { row: "kind", name: "Design systems", isShown: true },
    { row: "kind", name: "Design engineer", isShown: false },
    { row: "industry", name: "Education", isShown: true },
    { row: "industry", name: "Health", isShown: true },
    { row: "industry", name: "Music", isShown: false },
  ]);
  expect(listUnsortedPostings(database, set)).toEqual([]);
  expect(findFilterSetToStore(database)).toBeUndefined();
  expect(hasOpenProfileFilterTask(database)).toBe(false);
});
