import type { JobsSort } from "@job-finder/database/posting-queries";

const JOBS_SORTS: readonly JobsSort[] = ["date", "score"];

// Undefined for a value that is not a sort.
export function findJobsSort(value: string): JobsSort | undefined {
  return JOBS_SORTS.find((sort) => sort === value);
}
