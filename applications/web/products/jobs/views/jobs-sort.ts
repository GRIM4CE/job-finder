// Server and client files both import this, so it has no "use client" or "use
// server".
import type { JobsSort } from "@job-finder/database/posting-queries";

export function readJobsSort(value: string | string[] | undefined): JobsSort {
  return value === "score" ? "score" : "date";
}
