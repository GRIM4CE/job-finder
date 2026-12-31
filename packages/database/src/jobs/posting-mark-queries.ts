import type { Database } from "../database-connection.ts";

// A table that holds one yes or no of the app's for each posting it checked.
export type MarkTable =
  | { readonly table: "agency_check"; readonly column: "is_agency" }
  | { readonly table: "contract_check"; readonly column: "is_contract" };

export type PostingMark = {
  readonly postingId: number;
  readonly isMarked: boolean;
  readonly now: string;
};

// For a query that has posting: the posting's mark, or null with none.
export function postingMarkSql({ table, column }: MarkTable): string {
  return `(SELECT ${table}.${column} FROM ${table}
      WHERE ${table}.posting_id = posting.id)`;
}

export function hasPostingMark(
  database: Database,
  { table }: MarkTable,
  postingId: number,
): boolean {
  return (
    database
      .prepare(`SELECT 1 FROM ${table} WHERE posting_id = ?`)
      .get(postingId) !== undefined
  );
}

// A mark already stored for the posting is kept, so a second run adds no row.
export function insertPostingMark(
  database: Database,
  { table, column }: MarkTable,
  mark: PostingMark,
): void {
  database
    .prepare(
      `INSERT OR IGNORE INTO ${table} (posting_id, ${column}, created_at)
       VALUES (?, ?, ?)`,
    )
    .run(mark.postingId, mark.isMarked ? 1 : 0, mark.now);
}
