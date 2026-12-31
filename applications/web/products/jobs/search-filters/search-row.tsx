import type { JobsSort } from "@job-finder/database/posting-queries";
import type { ViewCounts } from "@job-finder/database/saved-job-queries";
import type { SearchSwitches } from "@job-finder/database/search-setting-queries";
import { Text } from "@job-finder/design-system/text";
import { SortSelect } from "../jobs-screen/list-selects";
import type { NewList } from "../views/jobs-views";
import { FilterMenu } from "./filter-menu";
import { LIST_NAMES } from "./list-names";
import styles from "./search-row.module.scss";

type SearchRowProps = {
  readonly view: NewList;
  readonly counts: ViewCounts;
  readonly sort: JobsSort;
  readonly switches: SearchSwitches;
};

// An order says nothing about an empty list, and Unverified has one order only.
function ListOrder({
  view,
  total,
  sort,
}: Pick<SearchRowProps, "sort"> & { view: NewList; total: number }) {
  if (total === 0) {
    return null;
  }
  return view === "unverified" ? (
    <Text as="p" variant="hint" className={styles.hint}>
      Newest first
    </Text>
  ) : (
    <SortSelect view={view} sort={sort} />
  );
}

// The row over a list of Search: the open list's name and count, then the
// order, then the filter icon.
export function SearchRow(props: SearchRowProps) {
  const total = props.counts[props.view];
  return (
    <div className={styles.row}>
      <Text as="p" variant="item-title" className={styles.name}>
        {LIST_NAMES[props.view]}{" "}
        <Text as="span" variant="item-count" className={styles.count}>
          {String(total)}
        </Text>
      </Text>
      <ListOrder view={props.view} total={total} sort={props.sort} />
      <FilterMenu
        view={props.view}
        counts={{
          new: props.counts.new,
          unverified: props.counts.unverified,
          low: props.counts.low,
        }}
        sort={props.sort}
        switches={props.switches}
      />
    </div>
  );
}
