"use client";

import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { Select } from "@job-finder/design-system/select";
import { startTransition, useOptimistic, type ChangeEvent } from "react";
import { changeListSort } from "./change-list-sort-action";
import styles from "./jobs-page.module.scss";

const SORTS: readonly JobsSort[] = ["date", "score"];

// Each names the sort itself, because the select has no visible label.
const SORT_NAMES: Readonly<Record<JobsSort, string>> = {
  date: "Sort by date",
  score: "Sort by score",
};

// The pick shows at once, and the stored sort again when the save is over, so a
// save that failed leaves it where it was. autoComplete="off" stops the browser
// from restoring an old pick over the stored one.
export function SortSelect({
  view,
  sort,
}: {
  readonly view: JobsView;
  readonly sort: JobsSort;
}) {
  const [shownSort, showSort] = useOptimistic<string>(sort);

  function pickSort(event: ChangeEvent<HTMLSelectElement>): void {
    const { value } = event.currentTarget;
    const formData = new FormData();
    formData.set("view", view);
    formData.set("sort", value);
    startTransition(async () => {
      showSort(value);
      await changeListSort(formData).catch(() => undefined);
    });
  }

  return (
    <div className={styles.sort}>
      <Select
        variant="plain"
        label="Sort"
        autoComplete="off"
        value={shownSort}
        onChange={pickSort}
      >
        {SORTS.map((option) => (
          <option key={option} value={option}>
            {SORT_NAMES[option]}
          </option>
        ))}
      </Select>
    </div>
  );
}
