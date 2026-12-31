import type { JobBoard } from "@job-finder/database/board-job-queries";
import type { JobDetails } from "@job-finder/database/job-details-queries";

// Keyed by the name of the parser that read the alert, a sighting's source.
const SITE_NAMES: Readonly<Partial<Record<string, string>>> = {
  linkedin_alert: "LinkedIn",
  built_in_alert: "Built In",
};

const BOARD_NAMES: Readonly<Partial<Record<JobBoard, string>>> = {
  himalayas: "Himalayas",
  hacker_news: "Hacker News",
};

// Undefined for no board, which a posting from an alert has.
export function boardName(
  board: JobBoard | null | undefined,
): string | undefined {
  return board === null || board === undefined ? undefined : BOARD_NAMES[board];
}

// The site an alert came from. Undefined for any other source, or none.
export function alertSiteName(source: string | undefined): string | undefined {
  return source === undefined || !Object.hasOwn(SITE_NAMES, source)
    ? undefined
    : SITE_NAMES[source];
}

export type FoundOn = { readonly siteName: string | undefined };

// The "Found on" row and the replace link of a job's page. A saved job's
// posting is not replaced, so it has neither. A posting from a board names it,
// whatever has mentioned the job since.
export function foundOnOf(
  job: Pick<JobDetails, "savedJob" | "board">,
  source: string | undefined,
): FoundOn | undefined {
  return job.savedJob === undefined
    ? { siteName: boardName(job.board) ?? alertSiteName(source) }
    : undefined;
}
