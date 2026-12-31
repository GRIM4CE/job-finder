import type { Database } from "../database-connection.ts";

// How many of the newest saved jobs App quality judges by (record 0139).
export const JUDGED_JOB_COUNT = 20;

// The first reads that count: those of one model, saved since a moment.
export type CountedReads = {
  readonly model: string;
  // Undefined counts every one of them.
  readonly since: string | undefined;
};

export type ReadingQuality = {
  // These four are over the newest saved jobs, JUDGED_JOB_COUNT at most.
  readonly savedJobCount: number;
  readonly mustHaveCount: number;
  readonly missedMustHaveCount: number;
  readonly missedKnockoutCount: number;
  // The rest are over every read that counts.
  readonly postingsReadCount: number;
  readonly failedReadCount: number;
  readonly askCount: number;
  readonly otherAskCount: number;
};

function countedReadSql(table: string): string {
  return `${table}.kind = 'arrival' AND ${table}.model = :model
    AND ${table}.created_at >= :since`;
}

type SavedJobCounts = Pick<
  ReadingQuality,
  | "savedJobCount"
  | "mustHaveCount"
  | "missedMustHaveCount"
  | "missedKnockoutCount"
>;
type ReadCounts = Pick<ReadingQuality, "postingsReadCount" | "failedReadCount">;
type AskCounts = Pick<ReadingQuality, "askCount" | "otherAskCount">;
type CountedValues = { readonly model: string; readonly since: string };

function sumNewestSavedJobs(database: Database, counted: CountedValues) {
  return database
    .prepare(
      `SELECT COUNT(*) AS savedJobCount,
              IFNULL(SUM(must_have_count), 0) AS mustHaveCount,
              IFNULL(SUM(missed_must_haves), 0) AS missedMustHaveCount,
              IFNULL(SUM(missed_knockouts), 0) AS missedKnockoutCount
         FROM (SELECT read_comparison.*
                 FROM read_comparison
                 JOIN deep_read
                   ON deep_read.id = read_comparison.earlier_read_id
                WHERE ${countedReadSql("deep_read")}
                ORDER BY read_comparison.created_at DESC,
                         read_comparison.id DESC
                LIMIT :limit)`,
    )
    .get({ ...counted, limit: JUDGED_JOB_COUNT }) as SavedJobCounts;
}

function countReads(database: Database, counted: CountedValues) {
  return database
    .prepare(
      `SELECT COUNT(DISTINCT posting_id) FILTER (WHERE state = 'done')
                AS postingsReadCount,
              COUNT(*) FILTER (WHERE state = 'failed') AS failedReadCount
         FROM deep_read
        WHERE ${countedReadSql("deep_read")}`,
    )
    .get(counted) as ReadCounts;
}

// Only a done read has asks.
function countAsks(database: Database, counted: CountedValues) {
  return database
    .prepare(
      `SELECT COUNT(*) AS askCount,
              IFNULL(SUM(ask.is_other), 0) AS otherAskCount
         FROM ask
         JOIN deep_read ON deep_read.id = ask.deep_read_id
        WHERE ${countedReadSql("deep_read")}`,
    )
    .get(counted) as AskCounts;
}

export function readReadingQuality(
  database: Database,
  { model, since }: CountedReads,
): ReadingQuality {
  // Every time is later than the empty text.
  const counted = { model, since: since ?? "" };
  return {
    ...sumNewestSavedJobs(database, counted),
    ...countReads(database, counted),
    ...countAsks(database, counted),
  };
}
