import { isTextList } from "@job-finder/utilities/type-checks";
import { type Database, runInTransaction } from "../database-connection.ts";
import { hasFilteredVerdict } from "./filter-verdict-queries.ts";
import { FILTER_POSTING_TASK_KIND } from "./listing-queries.ts";
import {
  hasOwnerText,
  hasOwnerTextSql,
  isScoreOutdated,
  isScoreOutdatedSql,
} from "./owner-text-rules.ts";
import { POSTED_OR_SEEN_AT, postingCutoff } from "./posting-limits.ts";
import { DEEP_READ_POSTING_TASK_KIND } from "./posting-read-columns.ts";
import {
  hasOpenPostingTask,
  hasPostingTask,
  queuePostingTaskNow,
  queueTask,
} from "../mail/task-queries.ts";
import { findLatestProfileVersion } from "../profile/profile-version-queries.ts";

// The payload is JSON: {"postingId": <id>}, with "ignoreBudget": true when the
// call may run past the monthly allowance. It is defined here
// because the web app queues it and may not import the worker.
export const SCORE_POSTING_TASK_KIND = "score_posting";

export type ScoreReasons = {
  readonly canDo: string;
  readonly wantIt: string;
  readonly worthApplying: string;
};

export type ScoreRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly profile_version_id: number;
  readonly can_do: number;
  readonly want_it: number;
  readonly worth_applying: number;
  // JSON of ScoreReasons.
  readonly reasons: string;
  readonly basis: "full_description";
  readonly model: string;
  readonly created_at: string;
  // Null for a score made before the column.
  readonly summary: string | null;
  // JSON of an array of short strings. Only an old score has any.
  readonly tech_tags: string | null;
  // JSON of SummarySections, null for a score made before the column.
  readonly summary_sections: string | null;
  readonly company_label: string | null;
};

export type SummarySections = {
  // A score stored before this list has none, and is never rewritten.
  readonly theCompany?: readonly string[];
  readonly theJob: readonly string[];
  readonly payAndBenefits: readonly string[];
};

// summary_sections is undefined when the column is null or does not hold
// theJob and payAndBenefits.
export type LatestScore = Omit<ScoreRow, "tech_tags" | "summary_sections"> & {
  readonly summary_sections: SummarySections | undefined;
};

export type NewScore = {
  readonly postingId: number;
  readonly profileVersionId: number;
  readonly canDo: number;
  readonly wantIt: number;
  readonly worthApplying: number;
  readonly reasons: ScoreReasons;
  readonly basis: "full_description";
  readonly model: string;
  readonly createdAt: string;
  // A score made before migration 0014 has neither.
  readonly summary?: string;
  // A score made before migration 0016 has none.
  readonly summarySections?: SummarySections;
  readonly companyLabel?: string;
};

// Undefined when the column is null or does not hold the three reasons.
export function parseScoreReasons(
  text: string | null,
): ScoreReasons | undefined {
  if (text === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) {
      return undefined;
    }
    const { canDo, wantIt, worthApplying } = parsed as Record<string, unknown>;
    return typeof canDo === "string" &&
      typeof wantIt === "string" &&
      typeof worthApplying === "string"
      ? { canDo, wantIt, worthApplying }
      : undefined;
  } catch {
    return undefined;
  }
}

// Undefined when the column is null or does not hold theJob and payAndBenefits
// as lists of text. An old row holds two other lists, which are left out.
export function parseSummarySections(
  text: string | null,
): SummarySections | undefined {
  if (text === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) {
      return undefined;
    }
    const { theCompany, theJob, payAndBenefits } = parsed as Record<
      string,
      unknown
    >;
    if (!isTextList(theJob) || !isTextList(payAndBenefits)) {
      return undefined;
    }
    return isTextList(theCompany)
      ? { theCompany, theJob, payAndBenefits }
      : { theJob, payAndBenefits };
  } catch {
    return undefined;
  }
}

// The score with the highest id is the latest, and one made for an earlier text
// is left out, so the job counts as not scored. The query joins posting.
export const LATEST_SCORE_JOIN = `
  LEFT JOIN score ON score.id = (
    SELECT max(latest.id) FROM score AS latest
     WHERE latest.posting_id = posting.id)
    AND NOT ${isScoreOutdatedSql("score")}`;

// A read that is queued or running: its posting's score is queued when it ends.
function openReadTaskSql(postingIdExpression: string): string {
  return `SELECT 'queued' FROM task
           WHERE task.kind = '${DEEP_READ_POSTING_TASK_KIND}'
             AND task.status IN ('queued', 'running')
             AND json_extract(task.payload, '$.postingId') = ${postingIdExpression}`;
}

function newestScoreTaskSql(
  postingIdExpression: string,
  condition = "TRUE",
): string {
  return `SELECT task.status FROM task
           WHERE task.kind = '${SCORE_POSTING_TASK_KIND}'
             AND json_extract(task.payload, '$.postingId') = ${postingIdExpression}
             AND ${condition}
           ORDER BY task.id DESC LIMIT 1`;
}

// For a text the owner typed: queued while anything that leads to its score is
// open, and else how the newest score task since it was saved ended.
function replacedScoreTaskStatusSql(postingIdExpression: string): string {
  const since = `task.finished_at >= (
    SELECT owner_listing.updated_at FROM owner_listing
     WHERE owner_listing.posting_id = ${postingIdExpression})`;
  return `IFNULL(
    (SELECT 'queued' FROM task
      WHERE task.kind IN ('${FILTER_POSTING_TASK_KIND}', '${DEEP_READ_POSTING_TASK_KIND}', '${SCORE_POSTING_TASK_KIND}')
        AND task.status IN ('queued', 'running')
        AND json_extract(task.payload, '$.postingId') = ${postingIdExpression}
      LIMIT 1),
    (${newestScoreTaskSql(postingIdExpression, since)}))`;
}

// With no score task, a posting whose read is open counts as queued, so that
// its score shows as waiting.
export function newestScoreTaskStatusSql(postingIdExpression: string): string {
  return `IIF(
    ${hasOwnerTextSql(postingIdExpression)},
    ${replacedScoreTaskStatusSql(postingIdExpression)},
    IFNULL(
      (${newestScoreTaskSql(postingIdExpression)}),
      (${openReadTaskSql(postingIdExpression)} LIMIT 1)))`;
}

function writeScore(
  database: Database,
  score: NewScore,
  { insert, onConflict }: { insert: string; onConflict: string },
): void {
  database
    .prepare(
      `${insert} INTO score
         (posting_id, profile_version_id, can_do, want_it, worth_applying,
          reasons, basis, model, created_at, summary, summary_sections,
          company_label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ${onConflict}`,
    )
    .run(
      score.postingId,
      score.profileVersionId,
      score.canDo,
      score.wantIt,
      score.worthApplying,
      JSON.stringify(score.reasons),
      score.basis,
      score.model,
      score.createdAt,
      score.summary ?? null,
      score.summarySections === undefined
        ? null
        : JSON.stringify(score.summarySections),
      score.companyLabel ?? null,
    );
}

// A score already stored for the same posting and profile version is left as it
// is, so a second one adds no row.
export function insertScore(database: Database, score: NewScore): void {
  writeScore(database, score, { insert: "INSERT OR IGNORE", onConflict: "" });
}

// Writes over the score for the same posting and profile version, or adds it
// when there is none. No copy of the old one is kept.
export function replaceScore(database: Database, score: NewScore): void {
  writeScore(database, score, {
    insert: "INSERT",
    onConflict: `ON CONFLICT (posting_id, profile_version_id) DO UPDATE
      SET can_do = excluded.can_do, want_it = excluded.want_it,
          worth_applying = excluded.worth_applying,
          reasons = excluded.reasons, basis = excluded.basis,
          model = excluded.model, created_at = excluded.created_at,
          summary = excluded.summary, tech_tags = NULL,
          summary_sections = excluded.summary_sections,
          company_label = excluded.company_label`,
  });
}

export function findLatestScore(
  database: Database,
  postingId: number,
): LatestScore | undefined {
  const row = database
    .prepare(
      "SELECT * FROM score WHERE posting_id = ? ORDER BY id DESC LIMIT 1",
    )
    .get(postingId) as ScoreRow | undefined;
  return row === undefined
    ? undefined
    : {
        ...row,
        summary_sections: parseSummarySections(row.summary_sections),
      };
}

export function hasScorePostingTask(
  database: Database,
  postingId: number,
): boolean {
  return hasPostingTask(database, SCORE_POSTING_TASK_KIND, postingId);
}

export function hasOpenScorePostingTask(
  database: Database,
  postingId: number,
): boolean {
  return hasOpenPostingTask(database, SCORE_POSTING_TASK_KIND, postingId);
}

export function queueScorePosting(
  database: Database,
  postingId: number,
  now: Date,
  isBudgetIgnored: boolean = false,
): void {
  queueTask(
    database,
    SCORE_POSTING_TASK_KIND,
    isBudgetIgnored ? { postingId, ignoreBudget: true } : { postingId },
    now,
    now,
  );
}

// Whether the posting has a score of the text in use.
function hasScoreInUse(database: Database, postingId: number): boolean {
  return (
    findLatestScore(database, postingId) !== undefined &&
    !isScoreOutdated(database, postingId)
  );
}

// The owner asked for this score, so the call runs past the monthly allowance.
export function queueScoreOnRequest(
  database: Database,
  postingId: number,
  now: Date,
): boolean {
  return runInTransaction(database, () => {
    const hasPosting =
      database.prepare("SELECT 1 FROM posting WHERE id = ?").get(postingId) !==
      undefined;
    if (
      !hasPosting ||
      hasScoreInUse(database, postingId) ||
      hasOpenScorePostingTask(database, postingId)
    ) {
      return false;
    }
    queueScorePosting(database, postingId, now, true);
    return true;
  });
}

// A model is paid for each score and read, and a posting this old is in no feed.
export function isPostingTooOld(
  database: Database,
  postingId: number,
  now: Date,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM posting
           JOIN listing ON listing.posting_id = posting.id
          WHERE posting.id = ? AND ${POSTED_OR_SEEN_AT} <= ?`,
      )
      .get(postingId, postingCutoff(now)) !== undefined
  );
}

// The owner asked for a replaced job to be scored again, so neither its age nor
// an earlier task stops it.
function queueScoreOfOwnerText(
  database: Database,
  postingId: number,
  now: Date,
  options: { readonly isBudgetIgnored: boolean },
): boolean {
  if (hasScoreInUse(database, postingId)) {
    return false;
  }
  queuePostingTaskNow(
    database,
    SCORE_POSTING_TASK_KIND,
    postingId,
    now,
    options,
  );
  return true;
}

// The read's task calls this however the read ended. A read that
// ends before any profile exists is queued when the first profile is saved.
export function queueScoreAfterRead(
  database: Database,
  postingId: number,
  now: Date,
  { isBudgetIgnored }: { readonly isBudgetIgnored: boolean },
): boolean {
  return runInTransaction(database, () => {
    if (
      findLatestProfileVersion(database) === undefined ||
      hasFilteredVerdict(database, postingId)
    ) {
      return false;
    }
    if (hasOwnerText(database, postingId)) {
      return queueScoreOfOwnerText(database, postingId, now, {
        isBudgetIgnored,
      });
    }
    if (
      isPostingTooOld(database, postingId, now) ||
      hasScorePostingTask(database, postingId)
    ) {
      return false;
    }
    queueScorePosting(database, postingId, now, isBudgetIgnored);
    return true;
  });
}

// Call it inside the transaction that inserts a profile version. Only the first
// save finds any: with a profile already saved, the read queues every score
// itself. A posting whose read is open gets its score when the read ends.
export function queueScoresForUnscoredPostings(
  database: Database,
  now: Date,
): number {
  return runInTransaction(database, () => {
    const postings = database
      .prepare(
        `SELECT posting.id FROM posting
           JOIN listing ON listing.posting_id = posting.id
          WHERE (listing.read_status = 'read'
                 OR ${hasOwnerTextSql("posting.id")})
            AND ${POSTED_OR_SEEN_AT} > ?
            AND EXISTS (
              SELECT 1 FROM filter_verdict
               WHERE filter_verdict.posting_id = posting.id)
            AND NOT EXISTS (
              SELECT 1 FROM filter_verdict
               WHERE filter_verdict.posting_id = posting.id
                 AND filter_verdict.outcome = 'filtered')
            AND posting.id NOT IN (SELECT posting_id FROM saved_job)
            AND NOT EXISTS (
              SELECT 1 FROM score WHERE score.posting_id = posting.id)
            AND NOT EXISTS (
              SELECT 1 FROM task
               WHERE task.kind = 'score_posting'
                 AND json_extract(task.payload, '$.postingId') = posting.id)
            AND NOT EXISTS (${openReadTaskSql("posting.id")})
          ORDER BY posting.id`,
      )
      .all(postingCutoff(now)) as { id: number }[];
    for (const { id } of postings) {
      queueScorePosting(database, id, now);
    }
    return postings.length;
  });
}
