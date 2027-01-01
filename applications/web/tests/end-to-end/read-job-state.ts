import { type Database } from "@job-finder/database/database-connection";
import {
  insertWaitingListing,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import {
  insertPosting,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import {
  findLatestProfileVersion,
  insertProfileVersion,
} from "@job-finder/database/profile-version-queries";
import {
  insertScore,
  queueScorePosting,
  type ScoreReasons,
  type SummarySections,
} from "@job-finder/database/score-queries";
import { insertSavedJob } from "@job-finder/database/saved-job-queries";
import { type TaskStatus } from "@job-finder/database/task-queries";
import {
  FAILED_CHECK_ATTEMPTS,
  minutesAgo,
  posting,
  seedPassingVerdicts,
  withDatabase,
} from "./database-state.ts";

// The latest profile version must exist.
export function seedScore(
  postingId: number,
  worthApplying: number,
  overrides: {
    canDo?: number;
    wantIt?: number;
    summary?: string;
  } = {},
): void {
  withDatabase((database) => {
    const profile = findLatestProfileVersion(database);
    if (profile === undefined) {
      throw new Error("A score needs a profile version: seed one first.");
    }
    insertScore(database, {
      postingId,
      profileVersionId: profile.id,
      canDo: overrides.canDo ?? 91,
      wantIt: overrides.wantIt ?? 86,
      worthApplying,
      reasons: {
        canDo: "A hand-made reason.",
        wantIt: "A hand-made reason.",
        worthApplying: "A hand-made reason.",
      },
      summary: overrides.summary,
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: new Date().toISOString(),
    });
  });
}

type JobSalary = {
  readonly minimumCents: number;
  readonly maximumCents: number;
  readonly period: "year" | "hour";
  readonly currency: string;
};

// A field that takes null leaves that fact out. One left undefined gets an
// invented value. isScored: false leaves out the whole score, and with it the
// summary. summarySections are left out unless given.
type ReadJobOptions = {
  readonly key: string;
  readonly title?: string;
  readonly company?: string;
  readonly location?: string;
  readonly address?: string;
  readonly firstSeenAt?: string;
  readonly industry?: string | null;
  readonly postedAt?: string | null;
  readonly description?: string | null;
  readonly salary?: JobSalary | null;
  readonly isScored?: boolean;
  readonly canDo?: number;
  readonly wantIt?: number;
  readonly worthApplying?: number;
  readonly reasons?: ScoreReasons;
  readonly summary?: string | null;
  readonly summarySections?: SummarySections;
  readonly companyLabel?: string;
  readonly isSaved?: boolean;
};

const DEFAULT_SALARY: JobSalary = {
  minimumCents: 15_000_000,
  maximumCents: 18_000_000,
  period: "year",
  currency: "USD",
};

// Each default is the first value of a small invented job; a test that
// asserts on one passes it.
const DEFAULT_REASONS: ScoreReasons = {
  canDo: "Your recent work covers what the role asks.",
  wantIt: "The product and the team match what you look for.",
  worthApplying: "It pays above your minimum and the stack is yours.",
};

function orDefault<Value>(
  given: Value | null | undefined,
  fallback: Value,
): Value | undefined {
  return given === undefined ? fallback : (given ?? undefined);
}

function ensureProfileVersion(database: Database): number {
  const latest = findLatestProfileVersion(database);
  return (
    latest ??
    insertProfileVersion(database, {
      body: "Ten years building web products.",
      minimumSalaryCents: 15_000_000,
      createdAt: new Date().toISOString(),
    })
  ).id;
}

function insertReadJobScore(
  database: Database,
  postingId: number,
  options: ReadJobOptions,
): void {
  insertScore(database, {
    postingId,
    profileVersionId: ensureProfileVersion(database),
    canDo: options.canDo ?? 91,
    wantIt: options.wantIt ?? 86,
    worthApplying: options.worthApplying ?? 88,
    reasons: options.reasons ?? DEFAULT_REASONS,
    summary: orDefault(
      options.summary,
      "Build the editor and sharing features of a small product.",
    ),
    summarySections: options.summarySections,
    companyLabel: options.companyLabel,
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: new Date().toISOString(),
  });
}

// The posting's listing is read and has passed the filter, as Search needs. It
// returns the posting's row.
export function seedReadJob(options: ReadJobOptions): PostingRow {
  return withDatabase((database) => {
    const row = insertPosting(
      database,
      posting({
        key: options.key,
        title: options.title,
        company: options.company,
        location: options.location ?? "Remote",
        url: options.address,
        firstSeenAt: options.firstSeenAt,
      }),
    );
    const salary = orDefault(options.salary, DEFAULT_SALARY);
    insertWaitingListing(database, row.id, new Date().toISOString());
    saveListingRead(
      database,
      row.id,
      {
        reader: "built_in",
        isOpen: true,
        locationText: undefined,
        salaryMinimumCents: salary?.minimumCents,
        salaryMaximumCents: salary?.maximumCents,
        salaryPeriod: salary?.period,
        salaryCurrency: salary?.currency,
        description: orDefault(
          options.description,
          "A made-up description of the work, the team and the product.",
        ),
        industry: orDefault(options.industry, "Software"),
        postedAt: orDefault(options.postedAt, minutesAgo(10)),
      },
      new Date().toISOString(),
    );
    seedPassingVerdicts(database, row.id);
    if (options.isScored !== false) {
      insertReadJobScore(database, row.id, options);
    }
    if (options.isSaved === true) {
      insertSavedJob(database, row.id, new Date().toISOString());
    }
    return row;
  });
}

function attemptsOf(status: TaskStatus): number {
  if (status === "queued") {
    return 0;
  }
  return status === "failed" ? FAILED_CHECK_ATTEMPTS : 1;
}

export function seedScoreTask(postingId: number, status: TaskStatus): void {
  withDatabase((database) => {
    const now = new Date();
    queueScorePosting(database, postingId, now);
    database
      .prepare(
        `UPDATE task
            SET status = ?, attempts = ?, finished_at = ?
          WHERE id = (SELECT max(id) FROM task WHERE kind = 'score_posting')`,
      )
      .run(
        status,
        attemptsOf(status),
        status === "done" || status === "failed" ? now.toISOString() : null,
      );
  });
}

export function scoreTaskPayloads(): unknown[] {
  return withDatabase((database) =>
    (
      database
        .prepare(
          "SELECT payload FROM task WHERE kind = 'score_posting' ORDER BY id",
        )
        .all() as { payload: string }[]
    ).map((row): unknown => JSON.parse(row.payload)),
  );
}

export function scoringCallCacheTokens() {
  return withDatabase((database) =>
    database
      .prepare(
        `SELECT cache_write_tokens, cache_read_tokens FROM model_call
          WHERE feature = 'scoring' ORDER BY id`,
      )
      .all()
      .map((row) => ({ ...row })),
  );
}
