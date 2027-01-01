import { type Database, runInTransaction } from "../database-connection.ts";
import { queueProfileFilterTask } from "../profile/profile-filter-task.ts";
import type { ResumeState } from "../resumes/resume-queries.ts";
import { keepSentResume } from "../resumes/sent-resume-queries.ts";
import {
  countFeedPostings,
  type JobsPage,
  jobsOrderSql,
  type PostingFeed,
} from "./posting-queries.ts";
import { countUnverifiedPostings } from "./unverified-posting-queries.ts";
import { IS_AGENCY_SQL } from "./agency-queries.ts";
import { LINK_BOARD_SQL, POSTING_LINK_SQL } from "./owner-text-rules.ts";
import type { JobBoard } from "./board-job-queries.ts";
import {
  POSTING_READ_SQL,
  type PostingReadFields,
  withPostingRead,
} from "./posting-read-columns.ts";
import { LATEST_SCORE_JOIN } from "./score-queries.ts";
import {
  DISMISSED_STATUS,
  END_STATUSES,
  type DismissedStatus,
  type EndStatus,
  type InProgressStatus,
} from "./saved-job-statuses.ts";

export type SavedJobStatus = InProgressStatus | EndStatus | DismissedStatus;

export type JobStageView = InProgressStatus | "closed";

export type JobsView = PostingFeed | "unverified" | JobStageView;

export type ViewCounts = Readonly<Record<JobsView, number>>;

export type SavedJobRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly status: SavedJobStatus;
  readonly closed_from: string | null;
  readonly origin: "app" | "import";
  // Set when a dismissed job is never to come back.
  readonly never_show_at: string | null;
  readonly saved_at: string;
  readonly updated_at: string;
};

// The listing and score fields are null when the job has none; summary also
// when the score predates it.
export type SavedJobWithPosting = SavedJobRow & {
  readonly title: string;
  readonly company: string;
  readonly location: string | null;
  readonly url: string | null;
  // The board whose link url is, null for any other link.
  readonly link_board: JobBoard | null;
  // When the job reached its status.
  readonly status_event_at: string;
  // The latest move to Applied; null when there is none.
  readonly applied_at: string | null;
  readonly first_seen_at: string;
  readonly posted_at: string | null;
  readonly industry: string | null;
  readonly is_agency: 0 | 1;
  readonly can_do: number | null;
  readonly want_it: number | null;
  readonly worth_applying: number | null;
  readonly summary: string | null;
  readonly company_label: string | null;
  // Undefined with no read in use.
  readonly posting_read: PostingReadFields | undefined;
  // The newest resume build's state and last_error, null with no build.
  readonly resume_state: ResumeState | null;
  readonly resume_error: string | null;
  // 1 when any build of the job is built.
  readonly has_built_resume: 0 | 1;
};

type StoredSavedJob = Omit<SavedJobWithPosting, "posting_read"> & {
  readonly posting_read: string | null;
};

export type StatusEventRow = {
  readonly id: number;
  readonly saved_job_id: number;
  readonly from_status: string | null;
  readonly to_status: string;
  readonly at: string;
  readonly recorded_at: string;
  readonly note: string | null;
};

type NewStatusEvent = {
  readonly savedJobId: number;
  // Undefined for the first event of a saved job.
  readonly fromStatus: string | undefined;
  readonly toStatus: string;
  readonly at: string;
  readonly recordedAt: string;
  readonly note?: string;
};

function statusesOfView(view: JobStageView): SavedJobStatus[] {
  return view === "closed" ? [...END_STATUSES] : [view];
}

// A dismissed job has ended too, so it records closed_from.
function isEndStatus(status: SavedJobStatus): boolean {
  return (
    status === DISMISSED_STATUS ||
    END_STATUSES.some((endStatus) => endStatus === status)
  );
}

function insertStatusEvent(
  database: Database,
  event: NewStatusEvent,
): StatusEventRow {
  return database
    .prepare(
      `INSERT INTO status_event
         (saved_job_id, from_status, to_status, at, recorded_at, note)
       VALUES (?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      event.savedJobId,
      event.fromStatus ?? null,
      event.toStatus,
      event.at,
      event.recordedAt,
      event.note ?? null,
    ) as StatusEventRow;
}

// Undefined, with nothing changed, means the posting is already saved or
// dismissed, or does not exist.
function insertJobWithStatus(
  database: Database,
  postingId: number,
  status: "saved" | DismissedStatus,
  at: string,
): SavedJobRow | undefined {
  return runInTransaction(database, () => {
    const savedJob = database
      .prepare(
        `INSERT INTO saved_job (posting_id, status, origin, saved_at, updated_at)
         SELECT id, ?, 'app', ?, ? FROM posting WHERE id = ?
         ON CONFLICT (posting_id) DO NOTHING
         RETURNING *`,
      )
      .get(status, at, at, postingId) as SavedJobRow | undefined;
    if (savedJob !== undefined) {
      insertStatusEvent(database, {
        savedJobId: savedJob.id,
        fromStatus: undefined,
        toStatus: status,
        at,
        recordedAt: at,
      });
    }
    return savedJob;
  });
}

export function insertSavedJob(
  database: Database,
  postingId: number,
  savedAt: string,
): SavedJobRow | undefined {
  return insertJobWithStatus(database, postingId, "saved", savedAt);
}

// A posting dismissed from New never had a status to close from, so closed_from
// stays null.
export function insertDismissedJob(
  database: Database,
  postingId: number,
  dismissedAt: string,
): SavedJobRow | undefined {
  return insertJobWithStatus(
    database,
    postingId,
    DISMISSED_STATUS,
    dismissedAt,
  );
}

export function isPostingDismissed(
  database: Database,
  postingId: number,
): boolean {
  return (
    database
      .prepare("SELECT 1 FROM saved_job WHERE posting_id = ? AND status = ?")
      .get(postingId, DISMISSED_STATUS) !== undefined
  );
}

export function isPostingSaved(database: Database, postingId: number): boolean {
  return (
    database
      .prepare("SELECT 1 FROM saved_job WHERE posting_id = ? AND status <> ?")
      .get(postingId, DISMISSED_STATUS) !== undefined
  );
}

type StatusChange = {
  readonly savedJobId: number;
  // A change whose saved job id now belongs to another posting is refused.
  readonly postingId: number;
  readonly status: SavedJobStatus;
  // When it happened, and when it was written down.
  readonly at: string;
  readonly recordedAt: string;
  // Only the app's own moves carry one.
  readonly note?: string;
};

function closedFromAfterChange(
  current: { status: SavedJobStatus; closed_from: string | null },
  newStatus: SavedJobStatus,
): string | null {
  const isEndNow = isEndStatus(current.status);
  const isEndNext = isEndStatus(newStatus);
  if (isEndNext && !isEndNow) {
    return current.status;
  }
  return isEndNow && !isEndNext ? null : current.closed_from;
}

// A dismissal or a return changes which jobs count, so the sorting under the
// profile's filters is queued.
function queueSortingOnDismissal(
  database: Database,
  { from_status: from, to_status: to, recorded_at: at }: StatusEventRow,
): void {
  if (from === DISMISSED_STATUS || to === DISMISSED_STATUS) {
    queueProfileFilterTask(database, new Date(at), { isBudgetIgnored: false });
  }
}

// What a move brings with it, in its transaction.
function followStatusChange(database: Database, event: StatusEventRow): void {
  if (event.to_status === "applied") {
    keepSentResume(database, event);
  }
  queueSortingOnDismissal(database, event);
}

// A job can move from any status to any other, closing and reopening included. Undefined means the change was refused and nothing was
// written.
export function changeSavedJobStatus(
  database: Database,
  change: StatusChange,
): SavedJobRow | undefined {
  const newStatus = change.status;
  return runInTransaction(database, () => {
    const current = database
      .prepare(
        "SELECT status, closed_from FROM saved_job WHERE id = ? AND posting_id = ?",
      )
      .get(change.savedJobId, change.postingId) as
      { status: SavedJobStatus; closed_from: string | null } | undefined;
    if (current === undefined || current.status === newStatus) {
      return undefined;
    }
    const changed = database
      .prepare(
        `UPDATE saved_job SET status = ?, closed_from = ?, updated_at = ?
          WHERE id = ? RETURNING *`,
      )
      .get(
        newStatus,
        closedFromAfterChange(current, newStatus),
        change.recordedAt,
        change.savedJobId,
      ) as SavedJobRow;
    const event = insertStatusEvent(database, {
      savedJobId: change.savedJobId,
      fromStatus: current.status,
      toStatus: newStatus,
      at: change.at,
      recordedAt: change.recordedAt,
      note: change.note,
    });
    followStatusChange(database, event);
    return changed;
  });
}

// For a query that has saved_job: when the job reached its status.
export const STATUS_EVENT_AT_SQL = `
  (SELECT at FROM status_event
    WHERE saved_job_id = saved_job.id
    ORDER BY id DESC LIMIT 1) AS status_event_at`;

// The same, and the job's latest move to Applied.
export const MOVE_DATES_SQL = `${STATUS_EVENT_AT_SQL},
  (SELECT at FROM status_event
    WHERE saved_job_id = saved_job.id AND to_status = 'applied'
    ORDER BY id DESC LIMIT 1) AS applied_at`;

const SAVED_JOB_WITH_POSTING_SELECT = `
  SELECT saved_job.*, posting.title, posting.company, posting.location,
         ${POSTING_LINK_SQL} AS url, ${LINK_BOARD_SQL} AS link_board,
         posting.first_seen_at,
         listing.industry, listing.posted_at,
         ${IS_AGENCY_SQL} AS is_agency,
         score.can_do, score.want_it, score.worth_applying,
         score.summary, score.company_label,
         newest_resume.state AS resume_state,
         newest_resume.last_error AS resume_error,
         EXISTS (SELECT 1 FROM resume
           WHERE saved_job_id = saved_job.id AND state = 'built')
           AS has_built_resume,
         ${MOVE_DATES_SQL},
         ${POSTING_READ_SQL}
    FROM saved_job
    JOIN posting ON posting.id = saved_job.posting_id
    LEFT JOIN listing ON listing.posting_id = posting.id
    LEFT JOIN resume AS newest_resume ON newest_resume.id =
      (SELECT max(id) FROM resume WHERE saved_job_id = saved_job.id)
    ${LATEST_SCORE_JOIN}`;

const SAVED_DATE_ORDER = "status_event_at DESC, saved_job.id DESC";

export function listSavedJobs(
  database: Database,
  view: JobStageView,
  page: JobsPage,
): SavedJobWithPosting[] {
  const statuses = statusesOfView(view);
  const placeholders = statuses.map(() => "?").join(", ");
  const rows = database
    .prepare(
      `${SAVED_JOB_WITH_POSTING_SELECT}
        WHERE saved_job.status IN (${placeholders})
        ORDER BY ${jobsOrderSql(page.sort, SAVED_DATE_ORDER)}
        LIMIT ? OFFSET ?`,
    )
    .all(...statuses, page.limit, page.offset ?? 0) as StoredSavedJob[];
  return rows.map(withPostingRead);
}

export function listStatusEvents(
  database: Database,
  savedJobId: number,
): StatusEventRow[] {
  return database
    .prepare(
      "SELECT * FROM status_event WHERE saved_job_id = ? ORDER BY id DESC",
    )
    .all(savedJobId) as StatusEventRow[];
}

// A dismissed job is in no view.
export function countJobsByView(database: Database, now: Date): ViewCounts {
  const statusRows = database
    .prepare(
      "SELECT status, count(*) AS job_count FROM saved_job GROUP BY status",
    )
    .all() as { status: SavedJobStatus; job_count: number }[];
  const countOf = (status: SavedJobStatus): number =>
    statusRows.find((row) => row.status === status)?.job_count ?? 0;
  return {
    new: countFeedPostings(database, "new", now),
    unverified: countUnverifiedPostings(database, now),
    saved: countOf("saved"),
    reviewing: countOf("reviewing"),
    applied: countOf("applied"),
    interviewing: countOf("interviewing"),
    offer: countOf("offer"),
    closed: END_STATUSES.reduce((sum, status) => sum + countOf(status), 0),
    low: countFeedPostings(database, "low", now),
  };
}
