// What the newest built resume of each saved job does not prove, for Growth
// (record 0137), and the skills the owner cleared from it (record 0167).
import type { Database } from "../database-connection.ts";
import type { AskRow } from "../jobs/deep-read-queries.ts";
import { postingTextOf } from "../jobs/posting-text.ts";
import { DISMISSED_STATUS } from "../jobs/saved-job-statuses.ts";
import { type NearBullet, nearBulletOf } from "./near-bullet.ts";
import { findNewestBuiltResume, type ResumeContent } from "./resume-queries.ts";

type JobWithResume = {
  readonly savedJobId: number;
  readonly postingId: number;
  readonly title: string;
  readonly company: string;
};

type AskOfResume = Pick<
  AskRow,
  "label" | "kind" | "name" | "position" | "quotes"
> & { readonly askId: number };

// One ask that a job's resume has no proof of.
export type UnprovenAsk = AskOfResume &
  Omit<JobWithResume, "savedJobId"> & {
    // The higher of two is the newer resume.
    readonly resumeId: number;
    // When that resume was built, its finished_at.
    readonly builtAt: string;
    readonly bankVersionId: number;
    // The words of the resume, as built.
    readonly content: ResumeContent;
    // The posting's text, where the lines behind the ask are.
    readonly description: string;
    readonly closest: NearBullet | undefined;
  };

// Every saved job with a built resume, those dismissed left out.
function jobsWithResumeOf(database: Database): JobWithResume[] {
  return database
    .prepare(
      `SELECT saved_job.id AS savedJobId, posting.id AS postingId,
              posting.title, posting.company
         FROM saved_job JOIN posting ON posting.id = saved_job.posting_id
        WHERE saved_job.status <> ?
          AND EXISTS (SELECT 1 FROM resume
                WHERE saved_job_id = saved_job.id AND state = 'built')`,
    )
    .all(DISMISSED_STATUS) as JobWithResume[];
}

export function countJobsWithBuiltResume(database: Database): number {
  return jobsWithResumeOf(database).length;
}

// Not proven, or only come close to. An ask named "other" is no one skill.
function unprovenOf(database: Database, resumeId: number): AskOfResume[] {
  return database
    .prepare(
      `SELECT ask.id AS askId, ask.label, ask.kind, ask.name, ask.position,
              ask.quotes
         FROM resume_ask JOIN ask ON ask.id = resume_ask.ask_id
        WHERE resume_ask.resume_id = ? AND ask.is_other = 0
          AND resume_ask.coverage IN ('none', 'soft')
        ORDER BY resume_ask.id`,
    )
    .all(resumeId) as AskOfResume[];
}

// One row for each such ask of each job's newest built resume.
export function listUnprovenAsks(database: Database): UnprovenAsk[] {
  return jobsWithResumeOf(database).flatMap(({ savedJobId, ...job }) => {
    const built = findNewestBuiltResume(database, savedJobId);
    if (built === undefined) {
      return [];
    }
    const description =
      postingTextOf(database, job.postingId)?.description ?? "";
    return unprovenOf(database, built.id).map((ask) => ({
      ...ask,
      ...job,
      resumeId: built.id,
      builtAt: built.finished_at,
      bankVersionId: built.bank_version_id,
      content: built.content,
      description,
      closest: nearBulletOf(ask.askId, built),
    }));
  });
}

export type ClearedSkillRow = {
  readonly id: number;
  readonly kind: "technology" | "skill";
  // The name Growth groups it under.
  readonly name: string;
  readonly cleared_at: string;
};

export type NewClearedSkill = Pick<ClearedSkillRow, "kind" | "name"> & {
  // ISO 8601 UTC with milliseconds, as a resume's finished_at is.
  readonly clearedAt: string;
};

export function listClearedSkills(database: Database): ClearedSkillRow[] {
  return database
    .prepare("SELECT id, kind, name, cleared_at FROM cleared_skill ORDER BY id")
    .all() as ClearedSkillRow[];
}

// A skill cleared before keeps its one row, with the later time.
export function saveClearedSkill(
  database: Database,
  { kind, name, clearedAt }: NewClearedSkill,
): void {
  database
    .prepare(
      `INSERT INTO cleared_skill (kind, name, cleared_at) VALUES (?, ?, ?)
       ON CONFLICT (kind, name) DO UPDATE SET cleared_at = excluded.cleared_at`,
    )
    .run(kind, name, clearedAt);
}
