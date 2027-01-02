import {
  findBankVersion,
  type BankVersionRow,
} from "@job-finder/database/bank-version-queries";
import {
  findBulletGrades,
  findOrAddBankBullets,
} from "@job-finder/database/bullet-grade-queries";
import type { Database } from "@job-finder/database/database-connection";
import {
  type AskRow,
  findDeepRead,
  type PostingRead,
} from "@job-finder/database/deep-read-queries";
import { postingTextOf } from "@job-finder/database/posting-text";
import {
  BUILD_RESUME_TASK_KIND,
  findResume,
  findSavedJob,
  finishResume,
  RESUME_FAILURE_REASONS,
  type ResumeEnd,
  type ResumeRow,
} from "@job-finder/database/resume-queries";
import { DISMISSED_STATUS } from "@job-finder/database/saved-job-statuses";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import { readStoredBank } from "@job-finder/portfolio-client/stored-bank";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { buildFingerprintOf } from "@job-finder/resume-building/build-fingerprint";
import {
  gradableBulletsOf,
  type PickGrade,
} from "@job-finder/resume-building/grade-bullets";
import {
  pickBullets,
  type PickInput,
  type Picking,
} from "@job-finder/resume-building/pick-bullets";
import { resumeContentOf } from "@job-finder/resume-building/resume-content";
import { resumeGradeOf } from "@job-finder/resume-building/resume-grade";
import { skillNamesOf } from "@job-finder/resume-building/skill-names";
import {
  type TopGapInput,
  topGapsOf,
} from "@job-finder/resume-building/top-gaps";
import { isFilled } from "@job-finder/utilities/text-checks";
import {
  type GradingDependencies,
  gradeMissingBullets,
} from "./bullet-grading-step.ts";
import {
  fittedEndOf,
  type MakeResumePdf,
  type PickedBuild,
  withMismatchLog,
} from "./resume-pdf-step.ts";
import { readResumeTask, type ResumeTask } from "./resume-task.ts";
import type { TaskHandler } from "./tick.ts";

export type BuildDependencies = GradingDependencies & {
  readonly makeResumePdf: MakeResumePdf;
};

type BuildSources = {
  readonly version: BankVersionRow;
  readonly read: PostingRead;
  readonly postingId: number;
  // The posting's text.
  readonly description: string;
};

// The last try's error begins with one of these when the grading call was the
// trouble.
const GRADING_REASONS = [
  RESUME_FAILURE_REASONS.unusableAnswer,
  RESUME_FAILURE_REASONS.noAnswer,
];

// Undefined for a job that was dismissed or whose posting has no text by now.
function sourcesOf(
  database: Database,
  resume: ResumeRow,
): BuildSources | undefined {
  const job = findSavedJob(database, resume.saved_job_id);
  if (job === undefined || job.status === DISMISSED_STATUS) {
    return undefined;
  }
  const description = postingTextOf(database, job.posting_id)?.description;
  if (!isFilled(description)) {
    return undefined;
  }
  const version = findBankVersion(database, resume.bank_version_id);
  const read = findDeepRead(database, resume.deep_read_id ?? 0);
  return version === undefined || read === undefined
    ? undefined
    : { version, read, postingId: job.posting_id, description };
}

// The id of each wording of the bank copy, by the bullet's id in the file.
function bankBulletIdsOf(
  database: Database,
  now: Date,
  bankVersionId: number,
  bank: ResumeBank,
): ReadonlyMap<string, number> {
  const bullets = bulletsOf(bank).map(({ id, text }) => ({ key: id, text }));
  const rows = findOrAddBankBullets(database, { bankVersionId, bullets, now });
  return new Map(rows.map((row) => [row.bullet_key, row.id]));
}

// The stored grades of the read's asks, for the wordings of this bank copy.
function pickGradesOf(
  database: Database,
  asks: readonly AskRow[],
  ids: ReadonlyMap<string, number>,
): PickGrade[] {
  const keys = new Map([...ids].map(([key, id]) => [id, key]));
  const askIds = asks.map(({ id }) => id);
  return findBulletGrades(database, askIds).flatMap((row) => {
    const bulletKey = keys.get(row.bank_bullet_id);
    const { ask_id: askId, match, reason } = row;
    return bulletKey === undefined ? [] : [{ askId, bulletKey, match, reason }];
  });
}

// An ask that no line proves or comes close to, and that Skills names.
function withSkillCoverage(
  asks: Picking["asks"],
  skillAskIds: ReadonlySet<number>,
): Picking["asks"] {
  return asks.map((ask) =>
    ask.coverage === "none" && skillAskIds.has(ask.askId)
      ? { ...ask, coverage: "skills_only" }
      : ask,
  );
}

// From each ask's label and its coverage as the resume keeps it.
function gradeOf(asks: readonly AskRow[], coverages: Picking["asks"]) {
  return resumeGradeOf(
    asks.flatMap(({ id, label }) =>
      coverages
        .filter(({ askId }) => askId === id)
        .map(({ coverage }) => ({ label, coverage })),
    ),
  );
}

// The top's missing pieces, each bullet named by its wording's id.
function topGapRowsOf(ids: ReadonlyMap<string, number>, input: TopGapInput) {
  return topGapsOf(input).map(({ bulletKey, ...gap }) => ({
    ...gap,
    bankBulletId: bulletKey === null ? null : (ids.get(bulletKey) ?? 0),
  }));
}

// The resume's end for one pick, before its PDF is made.
export function pickedEndOf(
  read: PostingRead,
  ids: ReadonlyMap<string, number>,
  input: PickInput,
): PickedBuild {
  const { bank, rules } = input;
  const picking = pickBullets(input);
  const picked = picking.bullets.map((row) => ({
    ...row,
    bankBulletId: ids.get(row.bulletKey) ?? 0,
  }));
  const page = picked.filter(({ placement }) => placement === "page");
  if (page.length === 0) {
    return { state: "failed", lastError: RESUME_FAILURE_REASONS.noBullets };
  }
  const made = { bank, read, rules, matches: picking.matches };
  const asks = withSkillCoverage(
    picking.asks,
    skillNamesOf(bank, read.asks, rules).askIds,
  );
  const content = resumeContentOf({ ...made, picked: page });
  const top = content.summary?.top;
  const gapInput = { ...made, picked: page, asks: picking.asks, top };
  return {
    state: "built",
    content,
    topGaps: topGapRowsOf(ids, gapInput),
    grade: gradeOf(read.asks, asks),
    bullets: picked,
    asks,
    builtFrom: buildFingerprintOf(rules),
  };
}

// The missing grades are asked for and saved first, so that a build that fails
// later pays nothing the second time.
async function builtEndOf(
  database: Database,
  now: Date,
  resume: ResumeRow,
  sources: BuildSources,
  build: BuildDependencies & Pick<ResumeTask, "isBudgetIgnored">,
): Promise<ResumeEnd> {
  const { version, read, postingId, description } = sources;
  const bank = readStoredBank(version);
  const ids = bankBulletIdsOf(database, now, version.id, bank);
  const isGraded = await gradeMissingBullets(database, now, {
    ...build,
    postingId,
    description,
    asks: read.asks,
    bullets: gradableBulletsOf(bank).map(({ id, text }) => ({
      id: ids.get(id) ?? 0,
      text,
    })),
  });
  if (!isGraded) {
    return { state: "over_budget" };
  }
  const input = {
    bank,
    asks: read.asks,
    grades: pickGradesOf(database, read.asks, ids),
    rules: readTechnologyRules(database),
    frameworkLead: read.latest.framework_lead,
    now,
  };
  const make = withMismatchLog(build.makeResumePdf, resume.id);
  return fittedEndOf(database, make, resume, {
    input,
    pickedEndOf: (cut) => pickedEndOf(read, ids, cut),
  });
}

// Grades the bank's bullets, picks those for a resume whose save read is done
// and makes its PDF within the page limit. A row that is not building is left
// as it is.
export function createBuildResume(
  dependencies: BuildDependencies,
): TaskHandler {
  return async (database, now, payload) => {
    const { resumeId, isBudgetIgnored } = readResumeTask(
      payload,
      BUILD_RESUME_TASK_KIND,
    );
    const resume = findResume(database, resumeId);
    if (resume?.state !== "building") {
      return;
    }
    const sources = sourcesOf(database, resume);
    const end: ResumeEnd =
      sources === undefined
        ? {
            state: "failed",
            lastError: RESUME_FAILURE_REASONS.nothingToBuildFrom,
          }
        : await builtEndOf(database, now, resume, sources, {
            ...dependencies,
            isBudgetIgnored,
          });
    finishResume(database, resume.id, end, now);
  };
}

export function failBuildResume(
  database: Database,
  now: Date,
  payload: unknown,
  errorMessage: string,
): void {
  const lastError =
    GRADING_REASONS.find((reason) => errorMessage.startsWith(reason)) ??
    RESUME_FAILURE_REASONS.buildFailed;
  const { resumeId } = readResumeTask(payload, BUILD_RESUME_TASK_KIND);
  finishResume(database, resumeId, { state: "failed", lastError }, now);
}
