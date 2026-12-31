// Which filters of Improve your resume show, their numbers and the jobs a choice
// of them leaves. No database, and only types from the packages, so the browser
// can run it.
import type { ProfileFilter } from "@job-finder/database/profile-filter-queries";

// A filter with fewer counted jobs is hidden.
export const LEAST_FILTER_JOBS = 10;
// The lines of a panel.
export const MOST_LINES = 3;

export const FILTER_LINE_WORDS = {
  being_made: "Your filters are being worked out.",
  failed: "Your filters could not be worked out.",
} as const;

export const NO_MATCH_TEXT = "No jobs match these filters.";

type FilterRow = ProfileFilter["row"];

export type ShownFilter = ProfileFilter & {
  readonly key: string;
  // The counted postings the filter holds.
  readonly postingIds: readonly number[];
};

// The filters of a set that show, in its order. A posting's numbers are the
// places, from 1, of the filters it belongs to.
export function shownFiltersOf(
  filters: readonly ProfileFilter[],
  numbersByPosting: ReadonlyMap<number, readonly number[]>,
  countedPostingIds: readonly number[],
): ShownFilter[] {
  return filters
    .map(({ row, name }, index) => ({
      key: `${row}:${name}`,
      row,
      name,
      postingIds: countedPostingIds.filter((id) =>
        numbersByPosting.get(id)?.includes(index + 1),
      ),
    }))
    .filter(({ postingIds }) => postingIds.length >= LEAST_FILTER_JOBS);
}

// The jobs that any pressed filter of the row holds. Undefined with none
// pressed, which leaves every job.
function idsOfRow(
  filters: readonly ShownFilter[],
  pressed: ReadonlySet<string>,
  row: FilterRow,
): ReadonlySet<number> | undefined {
  const own = filters.filter(
    (filter) => filter.row === row && pressed.has(filter.key),
  );
  return own.length === 0
    ? undefined
    : new Set(own.flatMap(({ postingIds }) => postingIds));
}

// With both rows pressed, a job is left that both hold.
export function jobsLeftOf(
  filters: readonly ShownFilter[],
  pressed: ReadonlySet<string>,
  countedPostingIds: readonly number[],
): number[] {
  const rows = [
    idsOfRow(filters, pressed, "kind"),
    idsOfRow(filters, pressed, "industry"),
  ];
  return countedPostingIds.filter((id) =>
    rows.every((ids) => ids?.has(id) ?? true),
  );
}

// The jobs the filter would have with what is pressed in the other row.
export function filterNumberOf(
  filter: ShownFilter,
  filters: readonly ShownFilter[],
  pressed: ReadonlySet<string>,
): number {
  const otherRow = filter.row === "kind" ? "industry" : "kind";
  const other = idsOfRow(filters, pressed, otherRow);
  return filter.postingIds.filter((id) => other?.has(id) ?? true).length;
}

// The jobs of each pair of a kind or none and an industry or none. The jobs any
// choice of filters leaves are those of some of the pairs, put together.
export function choicePartsOf(
  filters: readonly ShownFilter[],
  countedPostingIds: readonly number[],
): ReadonlySet<number>[] {
  const choicesOf = (row: FilterRow) => [
    countedPostingIds,
    ...filters
      .filter((filter) => filter.row === row)
      .map(({ postingIds }) => postingIds),
  ];
  const industries = choicesOf("industry").map((ids) => new Set(ids));
  return choicesOf("kind").flatMap((kind) =>
    industries.map(
      (industry) => new Set(kind.filter((id) => industry.has(id))),
    ),
  );
}
