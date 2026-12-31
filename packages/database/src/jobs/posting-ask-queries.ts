// What the saved jobs ask for. A posting counts when its job is saved and not
// dismissed, and its read in use is done.
import type { Database } from "../database-connection.ts";
import type { AskRow } from "./deep-read-queries.ts";
import { readInUseIdSql } from "./posting-read-columns.ts";
import { postingTextOf } from "./posting-text.ts";
import { DISMISSED_STATUS } from "./saved-job-statuses.ts";

export type PostingAsk = Pick<AskRow, "kind" | "name" | "label" | "quotes"> & {
  readonly postingId: number;
};

export type CountedPosting = {
  readonly id: number;
  readonly title: string;
  readonly company: string;
  // The text in use.
  readonly description: string;
};

export const COUNTED_TABLES_SQL = `saved_job
  JOIN posting ON posting.id = saved_job.posting_id
  JOIN deep_read ON deep_read.id = ${readInUseIdSql("posting.id")}`;

// Its one parameter is the dismissed status.
export const IS_COUNTED_SQL = `deep_read.state = 'done' AND saved_job.status <> ?`;

// An ask named "other" is no one skill. A posting's asks are in the read's
// order.
export function listPostingAsks(database: Database): PostingAsk[] {
  return database
    .prepare(
      `SELECT posting.id AS postingId, ask.kind, ask.name, ask.label,
              ask.quotes
         FROM ${COUNTED_TABLES_SQL}
         JOIN ask ON ask.deep_read_id = deep_read.id AND ask.is_other = 0
        WHERE ${IS_COUNTED_SQL}
        ORDER BY posting.id DESC, ask.position`,
    )
    .all(DISMISSED_STATUS) as PostingAsk[];
}

// The highest id first. One that asks for nothing is here too.
export function listCountedPostings(database: Database): CountedPosting[] {
  const rows = database
    .prepare(
      `SELECT posting.id, posting.title, posting.company
         FROM ${COUNTED_TABLES_SQL}
        WHERE ${IS_COUNTED_SQL}
        ORDER BY posting.id DESC`,
    )
    .all(DISMISSED_STATUS) as Omit<CountedPosting, "description">[];
  return rows.map((row) => ({
    ...row,
    description: postingTextOf(database, row.id)?.description ?? "",
  }));
}
