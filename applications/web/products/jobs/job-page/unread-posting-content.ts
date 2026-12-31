import type { JobDetails } from "@job-finder/database/job-details-queries";
import { isUnread } from "@job-finder/database/unread-listing";
import { unreadLineOf } from "../posting-details/unread-line-text";

export type UnreadPosting = {
  readonly text: string;
  readonly hasRetry: boolean;
  readonly hasReplace: boolean;
};

type UnreadJob = Pick<
  JobDetails,
  | "url"
  | "read_status"
  | "last_error"
  | "read_task_status"
  | "read_task_run_after"
  | "savedJob"
>;

// What a job's page says in place of its summary. Undefined for a job that was
// read or never tried. A saved job's posting is not replaced (0133).
export function unreadPostingOf(
  job: UnreadJob,
  now: Date,
): UnreadPosting | undefined {
  return isUnread(job)
    ? { ...unreadLineOf(job, now), hasReplace: job.savedJob === undefined }
    : undefined;
}
