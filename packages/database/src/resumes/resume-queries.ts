import { isFilled } from "@job-finder/utilities/text-checks";
import { type Database, runInTransaction } from "../database-connection.ts";
import {
  type AskRow,
  findDoneDeepRead,
  postingTextHash,
} from "../jobs/deep-read-queries.ts";
import { READ_SAVED_POSTING_TASK_KIND } from "../jobs/posting-read-columns.ts";
import { postingTextOf } from "../jobs/posting-text.ts";
import {
  changeSavedJobStatus,
  type SavedJobRow,
} from "../jobs/saved-job-queries.ts";
import { DISMISSED_STATUS } from "../jobs/saved-job-statuses.ts";
import {
  hasOpenPostingTask,
  queuePostingTaskNow,
  queueTask,
} from "../mail/task-queries.ts";
import { getNewestBankVersion } from "../bank/bank-version-queries.ts";
import {
  REVIEW_RESUME_TASK_KIND,
  type ReviewState,
} from "./review-finding-queries.ts";
import {
  insertResumeLayout,
  type ResumeLayout,
} from "./resume-layout-queries.ts";
import { findSentResume, type SentResumeRow } from "./sent-resume-queries.ts";
import { contentOf } from "./stored-resume-content.ts";
import { insertTopGaps, type NewTopGap } from "./top-gap-queries.ts";

// The payload is JSON: {"resumeId": <id>}, with "ignoreBudget": true when the
// owner asked.
export const BUILD_RESUME_TASK_KIND = "build_resume";

// The history note of the move the first built resume makes.
export const RESUME_BUILT_NOTE = "Moved by the app when the resume was built";

// What a failure's reason calls a part of the PDF that may not wrap.
const WIDE_PART_WORDS = {
  name: "The name",
  title: "The title",
  contact: "The contact line",
  role: "A job title",
  company: "A company line",
} as const;

// A page count is written in words from four, the fewest too many, to nine.
const FEWEST_TOO_MANY_PAGES = 4;
const PAGE_COUNT_WORDS = "four five six seven eight nine".split(" ");

function pageCountWordsOf(pageCount: number): string {
  return (
    PAGE_COUNT_WORDS[pageCount - FEWEST_TOO_MANY_PAGES] ?? String(pageCount)
  );
}

// What a failed build is left saying. The owner reads these.
export const RESUME_FAILURE_REASONS = {
  tooShort: "The posting is too short to read.",
  unusableAnswer: "The AI gave an answer that could not be used.",
  noAnswer: "The AI did not answer.",
  nothingToBuildFrom: "The job has nothing to build from.",
  noBullets: "The resume bank has no bullets.",
  buildFailed: "Something went wrong while building it.",
  missingFont: "A font for the PDF is missing.",
  pdfMismatch: "A line in the PDF did not match the resume.",
  lineTooWide: (part: keyof typeof WIDE_PART_WORDS) =>
    `${WIDE_PART_WORDS[part]} is too wide for the page.`,
  tooManyPages: (pageCount: number) =>
    `Its must-have bullets need ${pageCountWordsOf(pageCount)} pages, and the limit is three.`,
} as const;

const LAST_ERROR_LIMIT = 500;

export type ResumeState = "building" | "built" | "over_budget" | "failed";

export type ResumeGrade = "A" | "B" | "C" | "D";

// How one bracket of a bullet was settled.
export type Tweak = {
  readonly kind: "bracket_kept" | "bracket_dropped" | "choice_picked" | "swap";
  // The bracket as the file has it, and the words kept, empty when dropped.
  readonly before: string;
  readonly after: string;
  readonly cause:
    "asked" | "not_asked" | "repeated" | "framework_lead" | "first_side";
};

export type BulletMatch = "full" | "soft" | "touches";

export type AskCoverage = "proven" | "soft" | "skills_only" | "none";

export type ResumeLine = {
  readonly bankBulletId: number;
  readonly text: string;
};

export type ResumeEntry = {
  // A job's role or a project's name. A job of a resume built before the company
  // line has its company here too.
  readonly heading: string;
  // Null for a project, which has none.
  readonly dates: string | null;
  // A job's company with its location, and what the job was. Both absent for a
  // project, and from a resume built before them.
  readonly company?: string;
  readonly description?: string;
  readonly lines: readonly ResumeLine[];
};

// What stands under the title, each part as it is shown.
export type ResumeHeader = {
  // These two are absent when the bank does not hold them.
  readonly name?: string;
  readonly place?: string;
  // The email, the site and each profile's address.
  readonly links: readonly string[];
};

// Counted in the characters of the plain words.
export type BoldSpan = { readonly start: number; readonly end: number };

// A piece of the bank chosen for the top of a resume.
export type TopPiece = {
  // Its entry's id in the file.
  readonly id: string;
  // Its words as drawn. A fit phrase has no capital here, also the first one.
  readonly text: string;
  // The posting's asks it answers.
  readonly askIds?: readonly number[];
  // The spans drawn in bold, in reading order. Absent with none.
  readonly bold?: readonly BoldSpan[];
};

export type ResumeTop = {
  readonly sentence?: TopPiece;
  // In the order drawn.
  readonly fits: readonly TopPiece[];
  // The result lines, in the order drawn. Absent from a resume built before them.
  readonly results?: readonly TopPiece[];
};

export type ResumeSummary = {
  readonly text: string;
  // Absent from a summary built before the pieces were kept.
  readonly top?: ResumeTop;
};

// The names of one group of the bank's skill list that the posting asks for.
export type SkillGroup = {
  readonly name: string;
  readonly skills: readonly string[];
};

// A job with no bullet on the page.
export type EarlierRole = {
  readonly role: string;
  // The company with its location.
  readonly company: string;
};

// The words of a built resume, as they were built. The optional parts are
// absent from one built before them.
export type ResumeContent = {
  readonly header?: ResumeHeader;
  readonly title?: string;
  readonly summary?: ResumeSummary;
  readonly jobs: readonly ResumeEntry[];
  readonly projects: readonly ResumeEntry[];
  // Only a resume built before the earlier roles has these, with their dates.
  readonly earlierJobs?: readonly Omit<ResumeEntry, "lines">[];
  readonly earlierRoles?: readonly EarlierRole[];
  // Only a resume built before the groups has skills, all in one list.
  readonly skills?: readonly string[];
  readonly skillGroups?: readonly SkillGroup[];
  readonly education?: readonly string[];
  // Those the swaps held at the build, which word a bullet left off. Absent with
  // no swaps, and from a resume built before them.
  readonly swappedSpellings?: readonly string[];
};

export type ResumeRow = {
  readonly id: number;
  readonly saved_job_id: number;
  // Null until the save read is done.
  readonly deep_read_id: number | null;
  readonly bank_version_id: number;
  readonly state: ResumeState;
  // Null unless the state is failed.
  readonly last_error: string | null;
  // JSON of a ResumeContent, null unless built.
  readonly content: string | null;
  readonly grade: ResumeGrade | null;
  readonly created_at: string;
  // Null while building.
  readonly finished_at: string | null;
  // Null unless built with a PDF. A row has one exactly when this is not null.
  readonly page_count: number | null;
  // The number the PDF drew, null too when none was saved.
  readonly phone: string | null;
  // The fingerprint of what it was built with. Null unless built,
  // and on a resume built before it was kept.
  readonly built_from: string | null;
  // Null when no review was asked for, as on a resume built before them.
  readonly review_state: ReviewState | null;
};

// A ResumeRow's columns. The PDF's bytes are left out of every read of a row.
const RESUME_COLUMNS = [
  "id",
  "saved_job_id",
  "deep_read_id",
  "bank_version_id",
  "state",
  "last_error",
  "content",
  "grade",
  "created_at",
  "finished_at",
  "page_count",
  "phone",
  "built_from",
  "review_state",
]
  .map((column) => `resume.${column}`)
  .join(", ");

export type ResumeBulletRow = {
  readonly id: number;
  readonly resume_id: number;
  readonly bank_bullet_id: number;
  // missed is one that came close and is not on the page.
  readonly placement: "page" | "missed";
  // The job's id in the file, or the project's name.
  readonly entry_key: string;
  readonly position: number;
  // JSON of an array of Tweak.
  readonly tweaks: string;
  // These three are null for a line that matches no ask.
  readonly ask_id: number | null;
  readonly match: BulletMatch | null;
  readonly reason: string | null;
};

export type NewResumeBullet = {
  readonly bankBulletId: number;
  readonly entryKey: string;
  readonly placement: ResumeBulletRow["placement"];
  readonly position: number;
  readonly tweaks: readonly Tweak[];
  readonly askId: number | null;
  readonly match: BulletMatch | null;
  readonly reason: string | null;
};

export type ResumeAskRow = {
  readonly id: number;
  readonly resume_id: number;
  readonly ask_id: number;
  readonly coverage: AskCoverage;
};

export type NewResumeAsk = {
  readonly askId: number;
  readonly coverage: AskCoverage;
};

export type ResumeEnd =
  | {
      readonly state: "built";
      readonly content: ResumeContent;
      readonly grade: ResumeGrade | null;
      readonly bullets: readonly NewResumeBullet[];
      readonly asks: readonly NewResumeAsk[];
      readonly topGaps: readonly NewTopGap[];
      readonly pdf: Uint8Array;
      readonly pageCount: number;
      // How the PDF set the text, kept with it.
      readonly layout: ResumeLayout;
      // The number the PDF drew, or null when none was saved.
      readonly phone: string | null;
      // The fingerprint of the rules and the picking the build used.
      readonly builtFrom: string;
    }
  | { readonly state: "over_budget" }
  | { readonly state: "failed"; readonly lastError: string };

// A row with its bullet's id in the bank file, and its wording as the file has
// it, brackets included.
export type BuiltResumeBullet = ResumeBulletRow & {
  readonly bullet_key: string;
  readonly wording: string;
};

// A row with what the save read holds of its ask.
export type BuiltResumeAsk = ResumeAskRow &
  Pick<AskRow, "label" | "name" | "kind" | "position" | "quotes">;

export type BuiltResume = Omit<ResumeRow, "content" | "finished_at"> & {
  readonly content: ResumeContent;
  readonly finished_at: string;
  // The version of the bank copy it was built from.
  readonly bankVersion: string;
  readonly bullets: readonly BuiltResumeBullet[];
  readonly asks: readonly BuiltResumeAsk[];
};

export type ShownResume = {
  // Of any state.
  readonly newest: ResumeRow;
  readonly built: BuiltResume | undefined;
  // When it is set, built is the resume that was sent.
  readonly sent: SentResumeRow | undefined;
};

export type ResumeStart = {
  readonly savedJobId: number;
  readonly now: Date;
  readonly isBudgetIgnored: boolean;
};

export function findResume(
  database: Database,
  resumeId: number,
): ResumeRow | undefined {
  return database
    .prepare(`SELECT ${RESUME_COLUMNS} FROM resume WHERE id = ?`)
    .get(resumeId) as ResumeRow | undefined;
}

// The build under way for the posting's saved job.
export function findBuildingResume(
  database: Database,
  postingId: number,
): ResumeRow | undefined {
  return database
    .prepare(
      `SELECT ${RESUME_COLUMNS} FROM resume
         JOIN saved_job ON saved_job.id = resume.saved_job_id
        WHERE saved_job.posting_id = ? AND resume.state = 'building'`,
    )
    .get(postingId) as ResumeRow | undefined;
}

export function findSavedJob(
  database: Database,
  savedJobId: number,
): SavedJobRow | undefined {
  return database
    .prepare("SELECT * FROM saved_job WHERE id = ?")
    .get(savedJobId) as SavedJobRow | undefined;
}

type QueuedBuild = {
  readonly deepReadId: number;
  readonly now: Date;
  readonly isBudgetIgnored: boolean;
};

// A build that has its read has its task queued, so a second call adds none.
export function queueResumeBuild(
  database: Database,
  resumeId: number,
  { deepReadId, now, isBudgetIgnored }: QueuedBuild,
): void {
  runInTransaction(database, () => {
    const given = database
      .prepare(
        `UPDATE resume SET deep_read_id = ?
          WHERE id = ? AND state = 'building' AND deep_read_id IS NULL`,
      )
      .run(deepReadId, resumeId);
    if (given.changes > 0) {
      const payload = isBudgetIgnored
        ? { resumeId, ignoreBudget: true }
        : { resumeId };
      queueTask(database, BUILD_RESUME_TASK_KIND, payload, now, now);
    }
  });
}

// What a build of the job would be made from. Undefined with no bank copy, for
// a dismissed job, one already being built and a posting with no text.
function findBuildSources(database: Database, savedJobId: number) {
  const bank = getNewestBankVersion(database);
  const job = findSavedJob(database, savedJobId);
  if (
    bank === undefined ||
    job === undefined ||
    job.status === DISMISSED_STATUS ||
    findBuildingResume(database, job.posting_id) !== undefined
  ) {
    return undefined;
  }
  const description = postingTextOf(database, job.posting_id)?.description;
  return isFilled(description)
    ? { bank, postingId: job.posting_id, description }
    : undefined;
}

// The save read, or the build when that read of the text is done.
function queueWhatIsMissing(
  database: Database,
  resumeId: number,
  { postingId, description }: { postingId: number; description: string },
  { now, isBudgetIgnored }: ResumeStart,
): void {
  const textHash = postingTextHash(description);
  const read = findDoneDeepRead(database, postingId, textHash, "save");
  if (read === undefined) {
    queuePostingTaskNow(
      database,
      READ_SAVED_POSTING_TASK_KIND,
      postingId,
      now,
      { isBudgetIgnored },
    );
    return;
  }
  const deepReadId = read.latest.id;
  queueResumeBuild(database, resumeId, { deepReadId, now, isBudgetIgnored });
}

// Adds a building row on the newest bank copy and queues what is missing: the
// save read, or the build when that read is done. Returns whether it did.
export function startResume(database: Database, start: ResumeStart): boolean {
  return runInTransaction(database, () => {
    const sources = findBuildSources(database, start.savedJobId);
    if (sources === undefined) {
      return false;
    }
    const resume = database
      .prepare(
        `INSERT INTO resume (saved_job_id, bank_version_id, state, created_at)
         VALUES (?, ?, 'building', ?)
         RETURNING ${RESUME_COLUMNS}`,
      )
      .get(
        start.savedJobId,
        sources.bank.id,
        start.now.toISOString(),
      ) as ResumeRow;
    queueWhatIsMissing(database, resume.id, sources, start);
    return true;
  });
}

function insertBullets(
  database: Database,
  resumeId: number,
  bullets: readonly NewResumeBullet[],
): void {
  const insert = database.prepare(
    `INSERT INTO resume_bullet
       (resume_id, bank_bullet_id, placement, entry_key, position, tweaks,
        ask_id, match, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const bullet of bullets) {
    insert.run(
      resumeId,
      bullet.bankBulletId,
      bullet.placement,
      bullet.entryKey,
      bullet.position,
      JSON.stringify(bullet.tweaks),
      bullet.askId,
      bullet.match,
      bullet.reason,
    );
  }
}

function insertAsks(
  database: Database,
  resumeId: number,
  asks: readonly NewResumeAsk[],
): void {
  const insert = database.prepare(
    "INSERT INTO resume_ask (resume_id, ask_id, coverage) VALUES (?, ?, ?)",
  );
  for (const { askId, coverage } of asks) {
    insert.run(resumeId, askId, coverage);
  }
}

// Only the first resume built for a job moves it, and only out of Saved.
function moveJobToReviewing(
  database: Database,
  resume: ResumeRow,
  at: string,
): void {
  const job = findSavedJob(database, resume.saved_job_id);
  const hasEarlierResume =
    database
      .prepare(
        `SELECT 1 FROM resume
          WHERE saved_job_id = ? AND id <> ? AND state = 'built'`,
      )
      .get(resume.saved_job_id, resume.id) !== undefined;
  if (job?.status !== "saved" || hasEarlierResume) {
    return;
  }
  changeSavedJobStatus(database, {
    savedJobId: job.id,
    postingId: job.posting_id,
    status: "reviewing",
    at,
    recordedAt: at,
    note: RESUME_BUILT_NOTE,
  });
}

function endColumns(end: ResumeEnd) {
  const lastError =
    end.state === "failed" ? end.lastError.slice(0, LAST_ERROR_LIMIT) : null;
  if (end.state !== "built") {
    const none = { content: null, grade: null, pageCount: null };
    return { lastError, ...none, phone: null, pdf: null, builtFrom: null };
  }
  const { grade, pageCount, phone, pdf, builtFrom } = end;
  const content = JSON.stringify(end.content);
  return { lastError, content, grade, pageCount, phone, pdf, builtFrom };
}

// The review is a task of its own, which keeps to the budget.
function askForReview(database: Database, resumeId: number, now: Date): void {
  database
    .prepare("UPDATE resume SET review_state = 'waiting' WHERE id = ?")
    .run(resumeId);
  queueTask(database, REVIEW_RESUME_TASK_KIND, { resumeId }, now, now);
}

// The row's end, its PDF's layout, its bullets, its asks, its top's gaps, the
// job's move and the review's task, all or nothing. A row that is not building
// is left as it is.
export function finishResume(
  database: Database,
  resumeId: number,
  end: ResumeEnd,
  now: Date = new Date(),
): void {
  const at = now.toISOString();
  runInTransaction(database, () => {
    const columns = endColumns(end);
    const resume = database
      .prepare(
        `UPDATE resume
            SET state = ?, last_error = ?, content = ?, grade = ?,
                page_count = ?, phone = ?, pdf = ?, built_from = ?,
                finished_at = ?
          WHERE id = ? AND state = 'building'
          RETURNING ${RESUME_COLUMNS}`,
      )
      .get(
        end.state,
        columns.lastError,
        columns.content,
        columns.grade,
        columns.pageCount,
        columns.phone,
        columns.pdf,
        columns.builtFrom,
        at,
        resumeId,
      ) as ResumeRow | undefined;
    if (resume !== undefined && end.state === "built") {
      insertResumeLayout(database, resumeId, end.layout);
      insertBullets(database, resumeId, end.bullets);
      insertAsks(database, resumeId, end.asks);
      insertTopGaps(database, resumeId, end.topGaps);
      moveJobToReviewing(database, resume, at);
      askForReview(database, resumeId, now);
    }
  });
}

function builtBulletsOf(database: Database, resumeId: number) {
  return database
    .prepare(
      `SELECT resume_bullet.*, bank_bullet.bullet_key,
              bank_bullet.text AS wording
         FROM resume_bullet
         JOIN bank_bullet ON bank_bullet.id = resume_bullet.bank_bullet_id
        WHERE resume_bullet.resume_id = ? ORDER BY resume_bullet.id`,
    )
    .all(resumeId) as BuiltResumeBullet[];
}

function builtAsksOf(database: Database, resumeId: number) {
  return database
    .prepare(
      `SELECT resume_ask.*, ask.label, ask.name, ask.kind, ask.position,
              ask.quotes
         FROM resume_ask JOIN ask ON ask.id = resume_ask.ask_id
        WHERE resume_ask.resume_id = ? ORDER BY resume_ask.id`,
    )
    .all(resumeId) as BuiltResumeAsk[];
}

function builtResumeOf(database: Database, row: ResumeRow): BuiltResume {
  const bank = database
    .prepare("SELECT file_version FROM bank_version WHERE id = ?")
    .get(row.bank_version_id) as { file_version: string };
  return {
    ...row,
    content: contentOf(row.content ?? ""),
    // A built row has ended.
    finished_at: row.finished_at ?? row.created_at,
    bankVersion: bank.file_version,
    bullets: builtBulletsOf(database, row.id),
    asks: builtAsksOf(database, row.id),
  };
}

// The job's newest build of those the condition keeps.
function newestResumeOf(
  database: Database,
  savedJobId: number,
  condition: "" | "AND state = 'built'",
): ResumeRow | undefined {
  return database
    .prepare(
      `SELECT ${RESUME_COLUMNS} FROM resume WHERE saved_job_id = ? ${condition}
        ORDER BY id DESC LIMIT 1`,
    )
    .get(savedJobId) as ResumeRow | undefined;
}

// Whatever was sent.
export function findNewestBuiltResume(
  database: Database,
  savedJobId: number,
): BuiltResume | undefined {
  const row = newestResumeOf(database, savedJobId, "AND state = 'built'");
  return row === undefined ? undefined : builtResumeOf(database, row);
}

// A job that is applied to shows the resume that was sent, where one was kept.
export function findShownResume(
  database: Database,
  savedJobId: number,
): ShownResume | undefined {
  const newest = newestResumeOf(database, savedJobId, "");
  if (newest === undefined) {
    return undefined;
  }
  const sent = findSentResume(database, savedJobId);
  const sentRow = sent && findResume(database, sent.resume_id);
  const built = sentRow
    ? builtResumeOf(database, sentRow)
    : findNewestBuiltResume(database, savedJobId);
  return { newest, built, sent };
}

// Saved before the app built resumes: nothing shows a save since then, which
// would have added a row or queued the save read, and no listing came after it.
export function isSavedBeforeResumes(
  database: Database,
  { id, posting_id: postingId }: Pick<SavedJobRow, "id" | "posting_id">,
): boolean {
  const trace = database
    .prepare(
      `SELECT 1 FROM saved_job
        WHERE saved_job.id = ?
          AND (EXISTS (SELECT 1 FROM resume WHERE saved_job_id = saved_job.id)
            OR EXISTS (SELECT 1 FROM deep_read
                WHERE posting_id = saved_job.posting_id AND kind = 'save')
            OR EXISTS (SELECT 1 FROM listing
                WHERE posting_id = saved_job.posting_id
                  AND read_at > saved_job.saved_at))`,
    )
    .get(id);
  return (
    trace === undefined &&
    !hasOpenPostingTask(database, READ_SAVED_POSTING_TASK_KIND, postingId)
  );
}
