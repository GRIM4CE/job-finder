import type { Database } from "../database-connection.ts";
import { hasFilteredVerdict } from "./filter-verdict-queries.ts";
import type { ListingReadStatus } from "./listing-queries.ts";
import type { TaskStatus } from "../mail/task-queries.ts";
import {
  PASSED_FILTER_CONDITIONS,
  type PostingRow,
} from "./posting-queries.ts";
import {
  LATEST_SCORE_JOIN,
  newestScoreTaskStatusSql,
  parseSummarySections,
  type SummarySections,
} from "./score-queries.ts";
import { IS_AGENCY_SQL } from "./agency-queries.ts";
import { LINK_BOARD_SQL, POSTING_LINK_SQL } from "./owner-text-rules.ts";
import type { JobBoard } from "./board-job-queries.ts";
import { DISMISSED_STATUS } from "./saved-job-statuses.ts";
import type { SavedJobRow } from "./saved-job-queries.ts";
import { isUnread } from "./unread-listing.ts";
import {
  openReadSql,
  type UnverifiedPostingRow,
} from "./unverified-posting-queries.ts";

// What the job page reads. What is missing is null: a posting with no listing
// has a null read_status, and one with no score has null for every score field.
// A text the owner typed is the description, and reads as a read listing.
export type JobDetails = Pick<
  PostingRow,
  "id" | "title" | "company" | "location" | "url" | "first_seen_at" | "board"
> & {
  // The board whose link url is, null for any other link.
  readonly link_board: JobBoard | null;
  readonly read_status: ListingReadStatus | null;
  readonly last_error: string | null;
  // The read that is queued or running, if one is.
  readonly read_task_status: UnverifiedPostingRow["read_task_status"];
  readonly read_task_run_after: string | null;
  readonly is_agency: 0 | 1;
  readonly industry: string | null;
  readonly posted_at: string | null;
  readonly description: string | null;
  readonly salary_minimum_cents: number | null;
  readonly salary_maximum_cents: number | null;
  readonly salary_period: "year" | "hour" | null;
  readonly salary_currency: string | null;
  readonly can_do: number | null;
  readonly want_it: number | null;
  readonly worth_applying: number | null;
  // JSON of ScoreReasons, as stored.
  readonly reasons: string | null;
  readonly summary: string | null;
  readonly company_label: string | null;
  // Undefined when there is no score, or its sections cannot be read.
  readonly summary_sections: SummarySections | undefined;
  // As listFeedPostings reads them, so that the page shows the score as the
  // card does.
  readonly score_task_status: TaskStatus | null;
  readonly has_profile: 0 | 1;
  // Undefined when the job is not saved.
  readonly savedJob: SavedJobRow | undefined;
};

type JobDetailsRow = Omit<JobDetails, "summary_sections" | "savedJob"> & {
  readonly summary_sections: string | null;
  // Null when the posting has no listing.
  readonly has_passed_filter: 0 | 1 | null;
  readonly has_owner_text: 0 | 1;
};

const JOB_DETAILS_SELECT = `
  SELECT posting.id, posting.title, posting.company, posting.location,
         ${POSTING_LINK_SQL} AS url, ${LINK_BOARD_SQL} AS link_board,
         posting.first_seen_at, posting.board,
         IIF(owner_listing.description IS NULL, listing.read_status, 'read')
           AS read_status,
         listing.last_error,
         ${openReadSql("status")} AS read_task_status,
         ${openReadSql("run_after")} AS read_task_run_after,
         listing.industry, listing.posted_at,
         ${IS_AGENCY_SQL} AS is_agency,
         IFNULL(owner_listing.description, listing.description) AS description,
         listing.salary_minimum_cents,
         listing.salary_maximum_cents, listing.salary_period,
         listing.salary_currency,
         score.can_do, score.want_it, score.worth_applying, score.reasons,
         score.summary, score.summary_sections, score.company_label,
         ${newestScoreTaskStatusSql("posting.id")} AS score_task_status,
         EXISTS (SELECT 1 FROM profile_version) AS has_profile,
         ${PASSED_FILTER_CONDITIONS} AS has_passed_filter,
         owner_listing.description IS NOT NULL AS has_owner_text
    FROM posting
    LEFT JOIN listing ON listing.posting_id = posting.id
    LEFT JOIN owner_listing ON owner_listing.posting_id = posting.id
    ${LATEST_SCORE_JOIN}
   WHERE posting.id = ?`;

// The posting's facts, whether or not it has a page.
function readJob(database: Database, postingId: number) {
  const row = database.prepare(JOB_DETAILS_SELECT).get(postingId) as
    JobDetailsRow | undefined;
  if (row === undefined) {
    return undefined;
  }
  const {
    has_passed_filter: hasPassedFilter,
    has_owner_text: hasOwnerText,
    ...fields
  } = row;
  const savedJob = database
    .prepare("SELECT * FROM saved_job WHERE posting_id = ?")
    .get(postingId) as SavedJobRow | undefined;
  const job: JobDetails = {
    ...fields,
    summary_sections: parseSummarySections(row.summary_sections),
    savedJob,
  };
  return {
    job,
    hasPassedFilter: hasPassedFilter === 1,
    hasOwnerText: hasOwnerText === 1,
  };
}

// A saved job has a page in every status but dismissed. A job
// that is not saved has one when it passed the filter, at any age. An unread job
// and one with the owner's text have one unless a filter rule filtered them out.
export function findJobDetails(
  database: Database,
  postingId: number,
): JobDetails | undefined {
  const found = readJob(database, postingId);
  if (found === undefined) {
    return undefined;
  }
  const { job, hasPassedFilter, hasOwnerText } = found;
  if (job.savedJob !== undefined) {
    return job.savedJob.status === DISMISSED_STATUS ? undefined : job;
  }
  const hasPage =
    hasPassedFilter ||
    ((hasOwnerText || isUnread(job)) &&
      !hasFilteredVerdict(database, postingId));
  return hasPage ? job : undefined;
}

// A job whose posting can be replaced, its listing read or not: one that is not
// saved or dismissed and that no filter rule has filtered out.
export function findReplaceableJob(
  database: Database,
  postingId: number,
): JobDetails | undefined {
  const job = readJob(database, postingId)?.job;
  return job === undefined ||
    job.savedJob !== undefined ||
    hasFilteredVerdict(database, postingId)
    ? undefined
    : job;
}
