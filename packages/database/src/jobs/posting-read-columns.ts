import type { AskRow, Knockout, KnockoutKind } from "./deep-read-queries.ts";
import { isReadOfTextInUseSql } from "./owner-text-rules.ts";

// The payload is JSON: {"postingId": <id>}, with "ignoreBudget": true when the
// call may run past the monthly allowance (record 0082). It is here because
// score-queries reads it and may not import deep-read-queries, a cycle.
export const DEEP_READ_POSTING_TASK_KIND = "deep_read_posting";

// The second read a save queues (record 0136), with the same payload.
export const READ_SAVED_POSTING_TASK_KIND = "read_saved_posting";

// What knockout_check holds for a posting: the kinds the read lists no item
// for, and the positions of the `other` items that need no warning.
export type KnockoutCheck = {
  readonly kinds: readonly KnockoutKind[];
  readonly settled: readonly number[];
};

// What a card needs of the posting's read.
export type PostingReadFields = {
  readonly knockouts: readonly Knockout[];
  // In the order of the read.
  readonly technologies: readonly Pick<AskRow, "name" | "label">[];
  // The check of the read's own text. Undefined without one.
  readonly check: KnockoutCheck | undefined;
  // The posting has too little text to trust its score.
  readonly isTooShort: boolean;
};

// The id of the read in use: the newest done save read, else the newest done
// read, else the newest arrival row of any state (record 0136). A save read
// that is not done is never it, nor a read of another text than the owner's.
export function readInUseIdSql(postingIdExpression: string): string {
  return `(SELECT candidate.id FROM deep_read AS candidate
    WHERE candidate.posting_id = ${postingIdExpression}
      AND (candidate.kind = 'arrival' OR candidate.state = 'done')
      AND ${isReadOfTextInUseSql("candidate")}
    ORDER BY candidate.state = 'done' DESC, candidate.kind = 'save' DESC,
             candidate.id DESC
    LIMIT 1)`;
}

// For a query that has the table posting. It takes the read in use, and is null
// unless that one is done or too_short.
export const POSTING_READ_SQL = `
  (SELECT json_object(
       'knockouts', json(IFNULL(deep_read.knockouts, '[]')),
       'technologies', json((
         SELECT json_group_array(
             json_object('name', ask.name, 'label', ask.label)
             ORDER BY ask.position)
           FROM ask
          WHERE ask.deep_read_id = deep_read.id AND ask.kind = 'technology')),
       'check', json((
         SELECT json_object('kinds', json(kinds), 'settled', json(settled))
           FROM knockout_check
          WHERE knockout_check.posting_id = deep_read.posting_id
            AND knockout_check.text_hash = deep_read.text_hash
            AND knockout_check.kind = deep_read.kind)),
       'isTooShort',
       json(IIF(deep_read.state = 'too_short', 'true', 'false')))
     FROM deep_read
    WHERE deep_read.id = ${readInUseIdSql("posting.id")}
      AND deep_read.state IN ('done', 'too_short')) AS posting_read`;

// SQL writes a missing check as null.
function postingReadOf(json: string): PostingReadFields {
  const { check, ...fields } = JSON.parse(json) as PostingReadFields;
  return { ...fields, check: check ?? undefined };
}

// For a row that selects POSTING_READ_SQL.
export function withPostingRead<
  Row extends { readonly posting_read: string | null },
>(
  row: Row,
): Omit<Row, "posting_read"> & {
  readonly posting_read: PostingReadFields | undefined;
} {
  const read = row.posting_read;
  return {
    ...row,
    posting_read: read === null ? undefined : postingReadOf(read),
  };
}
