import type { Database } from "@job-finder/database/database-connection";
import { saveClearedSkill } from "@job-finder/database/growth-queries";
import { findJobDetails } from "@job-finder/database/job-details-queries";
import type { PostingRow } from "@job-finder/database/posting-queries";
import { READ_SAVED_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import {
  BUILD_RESUME_TASK_KIND,
  findBuildingResume,
  startResume,
} from "@job-finder/database/resume-queries";
import {
  finishReview,
  REVIEW_RESUME_TASK_KIND,
  type ReviewEnd,
} from "@job-finder/database/review-finding-queries";
import { savePosting } from "@job-finder/database/save-posting";
import { changeSavedJobStatus } from "@job-finder/database/saved-job-queries";
import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { createBuildResume, failBuildResume } from "../build-resume-handler.ts";
import { createReadSavedPosting } from "../read-saved-posting-handler.ts";
import { createReviewResume } from "../review-resume-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { runDueTasks } from "./run-due-tasks.ts";
import { seedLongLines } from "./seed-long-lines.ts";
import { NO_GRADE_COMPANY } from "./seed-deep-reads.ts";
import {
  EVERY_ASK_PROVEN_COMPANY,
  seedReadPosting,
} from "./seed-read-posting.ts";
import { seedReviewArchive } from "./seed-review-archive.ts";

const DAILY_CAP_DOLLARS = 5;
const HOURS_OLD = 26;
// The saved jobs that show each state of a resume.
// Its built resume has gaps.
const GAPS_COMPANY = "Gladewater Systems";
const BUILDING_COMPANY = "Ivywood Labs";
const FAILED_COMPANY = "Jasper Quay";
// Its built resume is left as one from before the app made PDFs.
const BEFORE_PDF_COMPANY = NO_GRADE_COMPANY;
// Its built resume has a PDF and no kept lines, as one built before them.
const BEFORE_LINES_COMPANY = "Stonebridge Data";
const OVER_BUDGET_COMPANY = "Linden Row Software";
const NO_COMMENT_COMPANY = "Quillon Tools";
// Applied to with the resume it was sent, built on the first copy of the bank.
const SENT_COMPANY = "Fairhaven Games";
// Built resumes whose review has no comment to show, on jobs applied to before
// a sent resume was kept.
const REVIEW_ENDS: readonly (readonly [string, ReviewEnd])[] = [
  [NO_COMMENT_COMPANY, { state: "done", findings: [] }],
  [BEFORE_LINES_COMPANY, { state: "failed" }],
  ["Tidewell Energy", { state: "over_budget" }],
];
// The reviews the seed writes itself, so that App quality has a bullet and a
// keyword flagged on two resumes whatever the fake client says.
const REPEATED_KEYWORD = "GraphQL";
const REPEATED_REVIEWS = [
  {
    company: GAPS_COMPANY,
    bulletKind: "awkward_wording",
    bulletNote: "The result reads as an afterthought.",
    keywordNote: "The posting lists it among its tools, and no bullet does.",
  },
  {
    company: EVERY_ASK_PROVEN_COMPANY,
    bulletKind: "weak_fit",
    bulletNote: "It says little about the product this job builds.",
    keywordNote: "The posting asks for it, and the skills leave it out.",
  },
] as const;

function buildHandlersWith(dailyCapDollars: number): TaskHandlers {
  return {
    [READ_SAVED_POSTING_TASK_KIND]: createReadSavedPosting({
      createClaudeClient: createFakeClaudeClient,
      createTypeSafeClient: createFakeTypeSafeClient,
      dailyCapDollars,
    }),
    [BUILD_RESUME_TASK_KIND]: createBuildResume({
      createClaudeClient: createFakeClaudeClient,
      dailyCapDollars,
      makeResumePdf,
    }),
  };
}

// In the order the worker takes them.
function handlersWith(dailyCapDollars: number): TaskHandlers {
  return {
    ...buildHandlersWith(dailyCapDollars),
    [REVIEW_RESUME_TASK_KIND]: createReviewResume({
      createClaudeClient: createFakeClaudeClient,
      dailyCapDollars,
    }),
  };
}

// Saved today, with the allowance spent, so its build is skipped.
async function seedOverBudget(
  database: Database,
  profileVersionId: number,
): Promise<void> {
  const posting = seedReadPosting(database, profileVersionId, {
    company: OVER_BUDGET_COMPANY,
    title: "Frontend Engineer",
    location: "Remote, United States",
    hoursOld: HOURS_OLD,
    score: { canDo: 83, wantIt: 77, worthApplying: 80 },
  });
  if (savePosting(database, posting.id, new Date()) === undefined) {
    throw new Error(`The seed could not save ${OVER_BUDGET_COMPANY}.`);
  }
  await runDueTasks(database, handlersWith(0));
}

function jobOf(
  database: Database,
  postings: readonly PostingRow[],
  company: string,
) {
  const posting = postings.find((candidate) => candidate.company === company);
  return posting === undefined
    ? undefined
    : findJobDetails(database, posting.id);
}

// The resume's id.
function startResumeOf(
  database: Database,
  postings: readonly PostingRow[],
  company: string,
): number {
  const job = jobOf(database, postings, company);
  const savedJobId = job?.savedJob?.id;
  const isStarted =
    savedJobId !== undefined &&
    startResume(database, {
      savedJobId,
      now: new Date(),
      isBudgetIgnored: false,
    });
  const resume = isStarted
    ? findBuildingResume(database, job?.id ?? 0)
    : undefined;
  if (resume === undefined) {
    throw new Error(`The seed could not start a resume for ${company}.`);
  }
  return resume.id;
}

function failResumeOf(
  database: Database,
  postings: readonly PostingRow[],
  company: string,
): void {
  const resumeId = startResumeOf(database, postings, company);
  failBuildResume(
    database,
    new Date(),
    { resumeId },
    "The seed fails this build.",
  );
}

// As every resume built before the app kept the lines.
function removeLayoutOf(database: Database, company: string): void {
  database
    .prepare(
      `DELETE FROM resume_layout
        WHERE resume_id IN (
          SELECT resume.id FROM resume
            JOIN saved_job ON saved_job.id = resume.saved_job_id
            JOIN posting ON posting.id = saved_job.posting_id
           WHERE posting.company = ?)`,
    )
    .run(company);
}

// As migrations 0038 and 0039 left every resume built before them.
function removePdfOf(database: Database, company: string): void {
  removeLayoutOf(database, company);
  database
    .prepare(
      `UPDATE resume
          SET page_count = NULL, phone = NULL, pdf = NULL, built_from = NULL
        WHERE saved_job_id IN (
          SELECT saved_job.id FROM saved_job
            JOIN posting ON posting.id = saved_job.posting_id
           WHERE posting.company = ?)`,
    )
    .run(company);
}

// The build is made from the copy of the bank that its row names.
function useFirstBankCopy(database: Database, resumeId: number): void {
  database
    .prepare(
      `UPDATE resume SET bank_version_id = (SELECT min(id) FROM bank_version)
        WHERE id = ?`,
    )
    .run(resumeId);
}

// The fake client gives no ask this coverage, which the app's note under the
// skills reads. With no name it takes every ask of the resume not proven.
function showInSkillsOnly(
  database: Database,
  company: string,
  askName: string | null,
): void {
  database
    .prepare(
      `UPDATE resume_ask SET coverage = 'skills_only'
        WHERE coverage IN ('none', 'soft')
          AND ask_id IN (SELECT id FROM ask WHERE name = coalesce(?, name))
          AND resume_id IN (
            SELECT resume.id FROM resume
              JOIN saved_job ON saved_job.id = resume.saved_job_id
              JOIN posting ON posting.id = saved_job.posting_id
             WHERE posting.company = ?)`,
    )
    .run(askName, company);
}

function markApplied(
  database: Database,
  postings: readonly PostingRow[],
  company: string,
): void {
  const job = jobOf(database, postings, company);
  const at = new Date().toISOString();
  const isMoved =
    job?.savedJob !== undefined &&
    changeSavedJobStatus(database, {
      savedJobId: job.savedJob.id,
      postingId: job.id,
      status: "applied",
      at,
      recordedAt: at,
    }) !== undefined;
  if (!isMoved) {
    throw new Error(`The seed could not mark ${company} Applied.`);
  }
}

// The first bullet of one resume's page that the other prints too.
function sharedBulletOf(
  database: Database,
  [first, second]: readonly number[],
): number {
  const shared = database
    .prepare(
      `SELECT bank_bullet_id FROM resume_bullet
        WHERE resume_id = ? AND placement = 'page'
          AND bank_bullet_id IN (SELECT bank_bullet_id FROM resume_bullet
                WHERE resume_id = ? AND placement = 'page')
        ORDER BY id LIMIT 1`,
    )
    .get(first, second) as { bank_bullet_id: number } | undefined;
  if (shared === undefined) {
    throw new Error("The seed found no bullet that two resumes print.");
  }
  return shared.bank_bullet_id;
}

function repeatedEndOf(
  review: (typeof REPEATED_REVIEWS)[number],
  bankBulletId: number,
): ReviewEnd {
  const bullet = {
    kind: review.bulletKind,
    about: "bullet",
    bankBulletId,
    keyword: null,
    note: review.bulletNote,
  } as const;
  const keyword = {
    kind: "missing_keyword",
    about: "keyword",
    bankBulletId: null,
    keyword: REPEATED_KEYWORD,
    note: review.keywordNote,
  } as const;
  return { state: "done", findings: [bullet, keyword] };
}

// Built without the review's handler, so that each review is still waiting.
// Their review tasks, run with the others', then do nothing.
async function seedReviewEnds(
  database: Database,
  postings: readonly PostingRow[],
): Promise<void> {
  const builds = REVIEW_ENDS.map(([company, end]) => ({
    resumeId: startResumeOf(database, postings, company),
    end,
  }));
  const repeated = REPEATED_REVIEWS.map((review) => ({
    resumeId: startResumeOf(database, postings, review.company),
    review,
  }));
  await runDueTasks(database, buildHandlersWith(DAILY_CAP_DOLLARS));
  const bankBulletId = sharedBulletOf(
    database,
    repeated.map(({ resumeId }) => resumeId),
  );
  for (const { resumeId, review } of repeated) {
    const end = repeatedEndOf(review, bankBulletId);
    finishReview(database, resumeId, end);
  }
  for (const { resumeId, end } of builds) {
    finishReview(database, resumeId, end);
  }
}

// Cleared after every build, so Growth leaves it out. The fake save read asks
// for it.
function clearOneSkill(database: Database): void {
  saveClearedSkill(database, {
    kind: "skill",
    name: "domain experience",
    clearedAt: new Date().toISOString(),
  });
}

// The built ones go through the handlers, as the worker would. One of them is
// then built again and fails. The one still being built is started last, so
// that its task stays queued.
export async function seedResumes(
  database: Database,
  profileVersionId: number,
  savedPostings: readonly PostingRow[],
): Promise<void> {
  await seedOverBudget(database, profileVersionId);
  failResumeOf(database, savedPostings, FAILED_COMPANY);
  await seedReviewEnds(database, savedPostings);
  // The fake client's review comments on this one and the sent one.
  startResumeOf(database, savedPostings, NO_GRADE_COMPANY);
  useFirstBankCopy(
    database,
    startResumeOf(database, savedPostings, SENT_COMPANY),
  );
  await runDueTasks(database, handlersWith(DAILY_CAP_DOLLARS));
  markApplied(database, savedPostings, SENT_COMPANY);
  // A note under the skills with one name, and one with several.
  showInSkillsOnly(database, BEFORE_LINES_COMPANY, "accessibility");
  showInSkillsOnly(database, NO_COMMENT_COMPANY, null);
  await seedLongLines(database, GAPS_COMPANY);
  removeLayoutOf(database, BEFORE_LINES_COMPANY);
  removePdfOf(database, BEFORE_PDF_COMPANY);
  failResumeOf(database, savedPostings, EVERY_ASK_PROVEN_COMPANY);
  startResumeOf(database, savedPostings, BUILDING_COMPANY);
  seedReviewArchive(database);
  clearOneSkill(database);
}
