import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { viewAddress } from "../views/page-number";
import { AddressSelect } from "./address-select";
import styles from "./jobs-page.module.scss";

const SORTS: readonly JobsSort[] = ["date", "score"];

// Each names the sort itself, because the select has no visible label.
const SORT_NAMES: Readonly<Record<JobsSort, string>> = {
  date: "Sort by date",
  score: "Sort by score",
};

// Another order has other pages, so a pick opens the first.
export function SortSelect({
  view,
  sort,
}: {
  readonly view: JobsView;
  readonly sort: JobsSort;
}) {
  return (
    <div className={styles.sort}>
      <AddressSelect
        label="Sort"
        address={viewAddress(view, undefined, sort)}
        options={SORTS.map((option) => ({
          address: viewAddress(view, undefined, option),
          name: SORT_NAMES[option],
        }))}
      />
    </div>
  );
}
