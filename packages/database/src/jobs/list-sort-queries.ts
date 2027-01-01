import type { Database } from "../database-connection.ts";
import type { JobsSort } from "./posting-queries.ts";
import type { JobStageView } from "./saved-job-queries.ts";

// A list that keeps an order: "new" is Search, whose lists share one.
export type SortedList = "new" | JobStageView;

type ListSortRow = {
  id: number;
  list: SortedList;
  sort: JobsSort;
};

const DEFAULT_SORT: JobsSort = "date";

export function readListSort(database: Database, list: SortedList): JobsSort {
  const row = database
    .prepare("SELECT sort FROM list_sort WHERE list = ?")
    .get(list) as Pick<ListSortRow, "sort"> | undefined;
  return row?.sort ?? DEFAULT_SORT;
}

// It stores the order asked for, so the same call twice changes nothing.
export function setListSort(
  database: Database,
  list: SortedList,
  sort: JobsSort,
): void {
  database
    .prepare(
      `INSERT INTO list_sort (list, sort) VALUES (?, ?)
       ON CONFLICT (list) DO UPDATE SET sort = excluded.sort`,
    )
    .run(list, sort);
}
