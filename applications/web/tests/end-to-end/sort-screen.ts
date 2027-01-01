import {
  readListSort,
  setListSort,
  type SortedList,
} from "@job-finder/database/list-sort-queries";
import type { JobsSort } from "@job-finder/database/posting-queries";
import { type Page, expect } from "@playwright/test";
import { withDatabase } from "./database-state.ts";
import { sortSelect } from "./screen-actions.ts";

export const BY_DATE = "Sort by date";
export const BY_SCORE = "Sort by score";

export async function expectShownSort(page: Page, name: string): Promise<void> {
  await expect(sortSelect(page).locator("option:checked")).toHaveText(name);
}

export async function pickSort(page: Page, name: string): Promise<void> {
  await sortSelect(page).selectOption({ label: name });
}

// The sort a list has kept, as after a pick on it.
export function seedListSort(list: SortedList, sort: JobsSort): void {
  withDatabase((database) => {
    setListSort(database, list, sort);
  });
}

export function storedListSort(list: SortedList): JobsSort {
  return withDatabase((database) => readListSort(database, list));
}
