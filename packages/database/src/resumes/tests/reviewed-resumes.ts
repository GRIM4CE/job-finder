// Jobs, built resumes with reviews, and the owner's notes, for the tests of
// what App quality lists.
import type { Database } from "../../database-connection.ts";
import { getNewestBankVersion } from "../../bank/bank-version-queries.ts";
import type { SavedJobRow } from "../../jobs/saved-job-queries.ts";
import { findOrAddBankBullets } from "../bullet-grade-queries.ts";
import { addOwnerNote, type NewOwnerNote } from "../owner-note-queries.ts";
import {
  findBuildingResume,
  finishResume,
  type ResumeLine,
  startResume,
} from "../resume-queries.ts";
import {
  finishReview,
  type NewReviewFinding,
} from "../review-finding-queries.ts";
import { A_PDF, addSavedWithText, NOW } from "./resume-state.ts";

export function onBullet(line: ResumeLine, note: string): NewReviewFinding {
  const { bankBulletId } = line;
  return {
    kind: "weak_fit",
    about: "bullet",
    bankBulletId,
    keyword: null,
    note,
  };
}

export function onKeyword(keyword: string, note: string): NewReviewFinding {
  const kind = "missing_keyword";
  return { kind, about: "keyword", bankBulletId: null, keyword, note };
}

export function onSummary(note: string): NewReviewFinding {
  const kind = "awkward_wording";
  return { kind, about: "summary", bankBulletId: null, keyword: null, note };
}

type Printed = {
  readonly lines?: readonly ResumeLine[];
  readonly projectLines?: readonly ResumeLine[];
};

function addJobTo(database: Database, company: string): SavedJobRow {
  const job = addSavedWithText(database, company);
  database
    .prepare("UPDATE posting SET company = ? WHERE id = ?")
    .run(company, job.posting_id);
  return job;
}

// A bullet of the bank, printed on a resume as the words given.
function lineIn(
  database: Database,
  { key, printed, wording }: Record<"key" | "printed" | "wording", string>,
): ResumeLine {
  const [bullet] = findOrAddBankBullets(database, {
    bankVersionId: getNewestBankVersion(database)?.id ?? 0,
    bullets: [{ key, text: wording }],
    now: NOW,
  });
  return { bankBulletId: bullet.id, text: printed };
}

function startBuildOf(database: Database, job: SavedJobRow): number {
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  return findBuildingResume(database, job.posting_id)?.id ?? 0;
}

// A built resume whose review is done with these comments.
function addReviewedTo(
  database: Database,
  job: SavedJobRow,
  {
    findings,
    lines = [],
    projectLines = [],
  }: Printed & { readonly findings: readonly NewReviewFinding[] },
): number {
  const resumeId = startBuildOf(database, job);
  const entryOf = (heading: string, entryLines: readonly ResumeLine[]) => ({
    heading,
    dates: null,
    lines: entryLines,
  });
  finishResume(database, resumeId, {
    ...A_PDF,
    state: "built",
    content: {
      jobs: [entryOf("Engineer", lines)],
      projects: [entryOf("A side project", projectLines)],
    },
    grade: null,
    bullets: [],
    asks: [],
    topGaps: [],
  });
  finishReview(database, resumeId, { state: "done", findings });
  return resumeId;
}

// The writers of the database a test has open, which must hold a copy of the
// bank.
export function writersOf(openDatabase: () => Database) {
  const addNoted = (noted: NewOwnerNote) => {
    addOwnerNote(openDatabase(), noted, NOW);
  };
  return {
    addJob: (company: string) => addJobTo(openDatabase(), company),
    lineOf: (key: string, printed: string, wording: string = printed) =>
      lineIn(openDatabase(), { key, printed, wording }),
    startBuild: (job: SavedJobRow) => startBuildOf(openDatabase(), job),
    addReviewed: (
      job: SavedJobRow,
      findings: readonly NewReviewFinding[],
      printed: Printed = {},
    ) => addReviewedTo(openDatabase(), job, { findings, ...printed }),
    addNote: (resumeId: number, note: string) => {
      addNoted({ resumeId, note, about: "resume", bankBulletId: null });
    },
    addBulletNote: (
      resumeId: number,
      { bankBulletId }: ResumeLine,
      note: string,
    ) => {
      addNoted({ resumeId, note, about: "bullet", bankBulletId });
    },
    addSummaryNote: (resumeId: number, note: string) => {
      addNoted({ resumeId, note, about: "summary", bankBulletId: null });
    },
  };
}
