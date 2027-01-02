import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import type { Database } from "@job-finder/database/database-connection";
import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import { findJobDetails } from "@job-finder/database/job-details-queries";
import type { TopThird } from "@job-finder/database/resume-layout-queries";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { buildFingerprintOf } from "@job-finder/resume-building/build-fingerprint";
import {
  finishResume,
  type NewResumeAsk,
  type NewResumeBullet,
  type ResumeContent,
  type ResumeGrade,
  type ResumeState,
  startResume,
} from "@job-finder/database/resume-queries";
import {
  finishReview,
  type NewReviewFinding,
  REVIEW_RESUME_TASK_KIND,
  type ReviewEnd,
} from "@job-finder/database/review-finding-queries";
import type { NewTopGap } from "@job-finder/database/top-gap-queries";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { sheetOf } from "@job-finder/resume-building/resume-sheet";
import { storeBank } from "./card-tags-screen.ts";
import { withDatabase, withDatabaseWhile } from "./database-state.ts";
import { resumeCard, seedFullJob } from "./job-page-screen.ts";
import { isSiteAddress, runWorkerUntilIdle } from "./screen-actions.ts";

export const BUILDING = "Building the resume.";
export const PRESS_FAILED = "Failed, try again";
// Long enough for a change the worker made to reach the open page.
export const REFRESH_WAIT_MILLISECONDS = 15_000;

// Long enough to be read, with the sentences the fake read quotes.
export const DESCRIPTION = [
  "About the work",
  "We build the editor and sharing features of a small product used by design teams, and ship every week.",
  "What you will do",
  "- Build new editor features in React with TypeScript.",
  "- Own the sharing features from the first sketch to release.",
  "- Review pull requests and mentor the two engineers beside you.",
  "- Keep the editor fast on large documents.",
  "- Write tests for the screens you build.",
  "What you need",
  "- Five years of professional experience building web products is required.",
  "- Deep experience with React and its rendering model.",
  "- Strong TypeScript, including types for a shared component library.",
  "- Experience building accessible React interfaces.",
  "- Clear writing, because the team works across several offices.",
  "Nice to have",
  "- Familiarity with GraphQL.",
].join("\n");

// Fails each change as when the server cannot be reached, until the returned
// function is run.
export async function blockSaves(page: Page): Promise<() => Promise<void>> {
  await page.route(isSiteAddress, (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  return () => page.unroute(isSiteAddress);
}

// The file that the card's Download PDF gives.
export async function downloadedFile(page: Page): Promise<Buffer> {
  const downloading = page.waitForEvent("download");
  await resumeCard(page).getByRole("link", { name: "Download PDF" }).click();
  const download = await downloading;
  return readFile(await download.path());
}

// A section of a built resume's sheet, by its heading.
export function sheetSectionOf(page: Page, name: string): Locator {
  return resumeCard(page)
    .locator("section")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}

// A PDF wraps a line over several, so words are compared without their spaces.
export const unspaced = (words: string) => words.replaceAll(/\s/g, "");

// A review's comment, on the summary or on a word of the posting.
export function commentOf(
  kind: NewReviewFinding["kind"],
  note: string,
): NewReviewFinding {
  const about = kind === "missing_keyword" ? "keyword" : "summary";
  const keyword = about === "keyword" ? "GraphQL" : null;
  return { kind, about, bankBulletId: null, keyword, note };
}

// The saved job of a posting.
export function savedJobIdOf(database: Database, postingId: number): number {
  const id = findJobDetails(database, postingId)?.savedJob?.id;
  if (id === undefined) {
    throw new Error("The posting is not saved.");
  }
  return id;
}

// Starts a build of the posting's saved job and lets the worker do it.
export async function buildByWorker(postingId: number): Promise<void> {
  withDatabase((database) => {
    const savedJobId = savedJobIdOf(database, postingId);
    const now = new Date();
    startResume(database, { savedJobId, now, isBudgetIgnored: false });
  });
  await runWorkerUntilIdle();
}

type SeededResume = {
  readonly savedJobId: number;
  // "built" when left out.
  readonly state?: ResumeState;
  // These six are a built one's.
  readonly content?: ResumeContent;
  readonly grade?: ResumeGrade;
  readonly bullets?: readonly NewResumeBullet[];
  readonly asks?: readonly NewResumeAsk[];
  // What its top lacks, and which must-haves its top third holds.
  readonly topGaps?: readonly NewTopGap[];
  readonly topThird?: TopThird;
  // The number its PDF drew.
  readonly phone?: string;
  // As a resume built before the app made PDFs.
  readonly isBuiltBeforePdf?: boolean;
  // As a resume with a PDF, built before the app kept its lines.
  readonly isBuiltBeforeLines?: boolean;
  // How its review ends: done with no comments when left out, so that no page
  // waits on one. "none" is a resume built before reviews.
  readonly review?: ReviewEnd | "waiting" | "none";
  // A failed one's.
  readonly lastError?: string;
  // The save read it was made from.
  readonly deepReadId?: number;
  readonly createdAt?: string;
};

function addBuildingRow(database: Database, resume: SeededResume): number {
  const bank = getNewestBankVersion(database);
  if (bank === undefined) {
    throw new Error("Store a copy of the bank before adding a resume.");
  }
  const row = database
    .prepare(
      `INSERT INTO resume
         (saved_job_id, deep_read_id, bank_version_id, state, created_at)
       VALUES (?, ?, ?, 'building', ?)
       RETURNING id`,
    )
    .get(
      resume.savedJobId,
      resume.deepReadId ?? null,
      bank.id,
      resume.createdAt ?? new Date().toISOString(),
    ) as { id: number };
  return row.id;
}

// A review that has ended has no task left for it.
function endReview(
  database: Database,
  resumeId: number,
  review: NonNullable<SeededResume["review"]>,
): void {
  if (review === "waiting") {
    return;
  }
  database
    .prepare("DELETE FROM task WHERE kind = ? AND payload = ?")
    .run(REVIEW_RESUME_TASK_KIND, JSON.stringify({ resumeId }));
  if (review === "none") {
    database
      .prepare("UPDATE resume SET review_state = NULL WHERE id = ?")
      .run(resumeId);
  } else {
    finishReview(database, resumeId, review);
  }
}

// As a resume built before the app kept the lines, or before it made PDFs.
function makeOlder(
  database: Database,
  resumeId: number,
  { isBuiltBeforePdf, isBuiltBeforeLines }: SeededResume,
): void {
  if (isBuiltBeforePdf || isBuiltBeforeLines) {
    database
      .prepare("DELETE FROM resume_layout WHERE resume_id = ?")
      .run(resumeId);
  }
  if (isBuiltBeforePdf) {
    database
      .prepare(
        `UPDATE resume
            SET page_count = NULL, phone = NULL, pdf = NULL, built_from = NULL
          WHERE id = ?`,
      )
      .run(resumeId);
  }
}

async function finishBuilt(
  database: Database,
  resumeId: number,
  { content = { jobs: [], projects: [] }, phone, ...resume }: SeededResume,
): Promise<void> {
  const result = await makeResumePdf({
    sheet: sheetOf(content, phone),
    createdAt: resume.createdAt ?? new Date().toISOString(),
  });
  if (result.kind !== "made") {
    throw new Error(`No PDF can be made: ${result.stop.reason}.`);
  }
  finishResume(database, resumeId, {
    state: "built",
    content,
    grade: resume.grade ?? null,
    bullets: resume.bullets ?? [],
    asks: resume.asks ?? [],
    topGaps: resume.topGaps ?? [],
    pdf: result.pdf,
    pageCount: result.pageCount,
    layout: { ...result.layout, topThird: resume.topThird },
    phone: phone ?? null,
    builtFrom: buildFingerprintOf(readTechnologyRules(database)),
  });
  endReview(
    database,
    resumeId,
    resume.review ?? { state: "done", findings: [] },
  );
  makeOlder(database, resumeId, resume);
}

// A build of a saved job, ended as the worker would end it, so a job's first
// built one moves it out of Saved. Returns its id. The database must stay open
// until it resolves.
export async function addResume(
  database: Database,
  resume: SeededResume,
): Promise<number> {
  const id = addBuildingRow(database, resume);
  const state = resume.state ?? "built";
  if (state === "built") {
    await finishBuilt(database, id, resume);
  } else if (state === "failed") {
    const lastError = resume.lastError ?? "Something went wrong.";
    finishResume(database, id, { state, lastError });
  } else if (state === "over_budget") {
    finishResume(database, id, { state });
  }
  return id;
}

// A saved job with a built resume, stored as the worker would leave it. Returns
// the posting's id.
export async function seedBuiltJob(
  content: ResumeContent,
  resume: Pick<
    SeededResume,
    "phone" | "isBuiltBeforePdf" | "isBuiltBeforeLines"
  > = {},
): Promise<number> {
  storeBank();
  const { id } = seedFullJob();
  await withDatabaseWhile(async (database) => {
    const savedJobId = savedJobIdOf(database, id);
    await addResume(database, { ...resume, savedJobId, content });
  });
  return id;
}
