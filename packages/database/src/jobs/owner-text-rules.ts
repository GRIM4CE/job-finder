import type { Database } from "../database-connection.ts";

// What a description the owner typed changes elsewhere. It imports no query
// file, so that any of them can import it without a circle.

export function hasOwnerTextSql(postingIdExpression: string): string {
  return `EXISTS (
    SELECT 1 FROM owner_listing
     WHERE owner_listing.posting_id = ${postingIdExpression}
       AND owner_listing.description IS NOT NULL)`;
}

export function hasOwnerText(database: Database, postingId: number): boolean {
  const row = database
    .prepare(`SELECT ${hasOwnerTextSql("?")} AS has_owner_text`)
    .get(postingId) as { has_owner_text: 0 | 1 };
  return row.has_owner_text === 1;
}

// Where the posting link goes: the link the owner gave, read or not, else the
// company's board's, else the posting's own. For a query that has posting.
export const POSTING_LINK_SQL = `COALESCE(
    (SELECT owner_listing.url FROM owner_listing
      WHERE owner_listing.posting_id = posting.id),
    (SELECT listing.company_board_url FROM listing
      WHERE listing.posting_id = posting.id),
    posting.url)`;

// The board whose link POSTING_LINK_SQL gives: null for a posting from alert
// email, and once the owner gave a link. For a query that has posting.
export const LINK_BOARD_SQL = `IIF(EXISTS (
    SELECT 1 FROM owner_listing
     WHERE owner_listing.posting_id = posting.id
       AND owner_listing.url IS NOT NULL), NULL, posting.board)`;

// For a query on deep_read: false of a read of another text than the owner's.
export function isReadOfTextInUseSql(readTable: string): string {
  return `NOT EXISTS (
    SELECT 1 FROM owner_listing
     WHERE owner_listing.posting_id = ${readTable}.posting_id
       AND owner_listing.description IS NOT NULL
       AND owner_listing.text_hash <> ${readTable}.text_hash)`;
}

// The key the company is matched by: the one the owner gave the job, or else
// the posting's own. The table is posting or an alias of it.
export function companyKeySql(postingTable: string): string {
  return `IFNULL(
    (SELECT owner_listing.company_key FROM owner_listing
      WHERE owner_listing.posting_id = ${postingTable}.id),
    ${postingTable}.company_key)`;
}

// For a query on score: true of one made before the text in use was saved.
export function isScoreOutdatedSql(scoreTable: string): string {
  return `EXISTS (
    SELECT 1 FROM owner_listing
     WHERE owner_listing.posting_id = ${scoreTable}.posting_id
       AND owner_listing.description IS NOT NULL
       AND owner_listing.updated_at > ${scoreTable}.created_at)`;
}

// Of the posting's latest score. False with no score.
export function isScoreOutdated(
  database: Database,
  postingId: number,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM score
          WHERE score.id = (SELECT max(id) FROM score WHERE posting_id = ?)
            AND ${isScoreOutdatedSql("score")}`,
      )
      .get(postingId) !== undefined
  );
}
