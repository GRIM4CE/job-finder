import type { JobDetails } from "@job-finder/database/job-details-queries";
import { isUnread } from "@job-finder/database/unread-listing";
import { unreadLineOf } from "../posting-details/unread-line-text";

export type UnreadPosting = {
  readonly heading: string;
  readonly text: string;
  readonly hasRetry: boolean;
  readonly hasAddLink: boolean;
  readonly searchAddress: string;
};

type UnreadJob = Pick<
  JobDetails,
  | "title"
  | "company"
  | "url"
  | "read_status"
  | "last_error"
  | "read_task_status"
  | "read_task_run_after"
  | "savedJob"
>;

const SEARCH_ADDRESS = "https://www.google.com/search?q=";

// Each in double quotes, so that the search asks for the words together.
function searchAddressOf(title: string, company: string): string {
  const words = [title, company]
    .map((text) => `"${text.replaceAll('"', "")}"`)
    .join(" ");
  return `${SEARCH_ADDRESS}${encodeURIComponent(words)}`;
}

// What a job's page says in place of its summary. Undefined for a job that was
// read or never tried. A saved job's posting is not replaced.
export function unreadPostingOf(
  job: UnreadJob,
  now: Date,
): UnreadPosting | undefined {
  if (!isUnread(job)) {
    return undefined;
  }
  return {
    heading:
      job.read_task_status === null ? "Could not be read" : "Not read yet",
    ...unreadLineOf(job, now),
    hasAddLink: job.savedJob === undefined,
    searchAddress: searchAddressOf(job.title, job.company),
  };
}
