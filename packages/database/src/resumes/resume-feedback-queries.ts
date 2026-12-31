// What App quality lists about the built resumes: the review's comments and the
// owner's notes (records 0150, 0152).
import type { Database } from "../database-connection.ts";
import { DISMISSED_STATUS } from "../jobs/saved-job-statuses.ts";
import type { NoteSubject } from "./owner-note-queries.ts";
import type {
  ReviewFindingRow,
  ReviewKind,
  ReviewSubject,
} from "./review-finding-queries.ts";
import { storedLineOf } from "./stored-resume-content.ts";

// A bullet or keyword with comments alone is listed from this many resumes.
const FEWEST_RESUMES_THAT_REPEAT = 2;
// What an archived line comes back with, once there is a new one.
const SUBJECTS_THAT_COME_BACK: ReadonlySet<FeedbackEntry["subject"]> = new Set([
  "bullet",
  "keyword",
]);

export type FeedbackLine = {
  // A comment's or a note's, so the two may share one.
  readonly id: number;
  readonly from: "review" | "owner";
  // The review's, and null for a note.
  readonly kind: ReviewKind | null;
  readonly note: string;
  // The job's.
  readonly title: string;
  readonly company: string;
};

export type FeedbackEntry = {
  readonly subject: "bullet" | "keyword" | "summary" | "resume";
  // The bullet's line as the newest resume with a comment or a note on it prints
  // it, the keyword as its newest comment has it, or "" for the other two.
  readonly words: string;
  readonly resumeCount: number;
  // The newest resume first, and within a resume the comments in the card's
  // order, then the notes, the oldest first.
  readonly lines: readonly FeedbackLine[];
  // The newest batch that holds one of its lines. Null for an entry that has no
  // archived line, and for a batch's own entries.
  readonly seenAgainAt: string | null;
};

// A comment or a note, with what it is about.
export type FeedbackRow = FeedbackLine &
  Pick<
    ReviewFindingRow,
    "resume_id" | "bank_bullet_id" | "keyword" | "archive_id"
  > & {
    readonly about: Exclude<ReviewSubject, "summary"> | NoteSubject;
    // Null unless it is about a bullet.
    readonly bullet_key: string | null;
    // The resume's stored content.
    readonly content: string;
    // The time of its batch, null while it is not archived.
    readonly archived_at: string | null;
  };

// Those of each job's newest built resume, once its review is done, but for a
// dismissed job's, and every archived one (record 0152). None on a summary.
function commentsOf(database: Database): FeedbackRow[] {
  return database
    .prepare(
      `SELECT review_finding.*, 'review' AS "from", bank_bullet.bullet_key,
              resume.content, posting.title, posting.company,
              review_archive.created_at AS archived_at
         FROM review_finding
         JOIN resume ON resume.id = review_finding.resume_id
         JOIN saved_job ON saved_job.id = resume.saved_job_id
         JOIN posting ON posting.id = saved_job.posting_id
         LEFT JOIN bank_bullet
           ON bank_bullet.id = review_finding.bank_bullet_id
         LEFT JOIN review_archive
           ON review_archive.id = review_finding.archive_id
        WHERE review_finding.about <> 'summary'
          AND (review_finding.archive_id IS NOT NULL
            OR (resume.id = (SELECT max(built.id) FROM resume AS built
                    WHERE built.saved_job_id = resume.saved_job_id
                      AND built.state = 'built')
              AND resume.review_state = 'done'
              AND saved_job.status <> ?))
        ORDER BY resume.id DESC, review_finding.position`,
    )
    .all(DISMISSED_STATUS) as FeedbackRow[];
}

// Every note counts: of any build, and of a dismissed job too (record 0152).
function ownerNotesOf(database: Database): FeedbackRow[] {
  return database
    .prepare(
      `SELECT owner_note.id, 'owner' AS "from", NULL AS kind, owner_note.note,
              owner_note.resume_id, owner_note.about,
              owner_note.bank_bullet_id, NULL AS keyword,
              owner_note.archive_id, bank_bullet.bullet_key, resume.content,
              posting.title, posting.company,
              review_archive.created_at AS archived_at
         FROM owner_note
         JOIN resume ON resume.id = owner_note.resume_id
         JOIN saved_job ON saved_job.id = resume.saved_job_id
         JOIN posting ON posting.id = saved_job.posting_id
         LEFT JOIN bank_bullet ON bank_bullet.id = owner_note.bank_bullet_id
         LEFT JOIN review_archive ON review_archive.id = owner_note.archive_id
        ORDER BY resume.id DESC, owner_note.id`,
    )
    .all() as FeedbackRow[];
}

// A bullet is the same by its id in the bank file, whatever its wording, and a
// keyword whatever its letter case and outer spaces. All summaries are one, and
// all whole resumes.
function subjectKeyOf({ about, bullet_key, keyword }: FeedbackRow): string {
  if (about === "bullet") {
    return `bullet ${String(bullet_key)}`;
  }
  return about === "keyword"
    ? `keyword ${String(keyword).trim().toLowerCase()}`
    : about;
}

// A bullet's words are its line as printed, choices and swaps made, not the
// bank's wording.
function wordsOf(row: FeedbackRow): string {
  if (row.about === "bullet") {
    return storedLineOf(row.content, row.bank_bullet_id)?.text ?? "";
  }
  return row.keyword ?? "";
}

function resumeCountOf(rows: readonly FeedbackRow[]): number {
  return new Set(rows.map((row) => row.resume_id)).size;
}

// A note of the owner's lists a thing from its first resume.
function isListed(rows: readonly FeedbackRow[]): boolean {
  return (
    rows.some((row) => row.from === "owner") ||
    resumeCountOf(rows) >= FEWEST_RESUMES_THAT_REPEAT
  );
}

function lineOf({
  id,
  from,
  kind,
  note,
  title,
  company,
}: FeedbackRow): FeedbackLine {
  return { id, from, kind, note, title, company };
}

// Every note, and every comment that counts or is archived, one group for each
// thing, the newest resume first.
export function listFeedbackGroups(database: Database): FeedbackRow[][] {
  // The sort keeps each resume's comments before its notes, each in its order.
  const rows = [...commentsOf(database), ...ownerNotesOf(database)].toSorted(
    (first, second) => second.resume_id - first.resume_id,
  );
  return [...Map.groupBy(rows, subjectKeyOf).values()];
}

export function feedbackEntryOf(
  rows: readonly FeedbackRow[],
  seenAgainAt: string | null,
): FeedbackEntry {
  return {
    subject: rows[0].about,
    words: wordsOf(rows[0]),
    resumeCount: resumeCountOf(rows),
    lines: rows.map(lineOf),
    seenAgainAt,
  };
}

// An archived line is off the list, unless its bullet or keyword has a line
// that is not archived: then all of them are back.
function linesOnTheList(rows: readonly FeedbackRow[]): readonly FeedbackRow[] {
  const fresh = rows.filter((row) => row.archive_id === null);
  const isSeenAgain =
    fresh.length > 0 && SUBJECTS_THAT_COME_BACK.has(rows[0].about);
  return isSeenAgain ? rows : fresh;
}

// Times in ISO 8601 sort as text.
function newestArchiveTimeOf(rows: readonly FeedbackRow[]): string | null {
  const times = rows.flatMap((row) => row.archived_at ?? []);
  return times.toSorted().at(-1) ?? null;
}

// The entries come in no promised order.
export function listResumeFeedback(database: Database): FeedbackEntry[] {
  return listFeedbackGroups(database)
    .map(linesOnTheList)
    .filter(isListed)
    .map((rows) => feedbackEntryOf(rows, newestArchiveTimeOf(rows)));
}
