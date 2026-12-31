import type { Database } from "../database-connection.ts";
import type { DeepReadKind, DeepReadRow } from "./deep-read-queries.ts";
import type { KnockoutCheck } from "./posting-read-columns.ts";

export type KnockoutCheckRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly kind: DeepReadKind;
  readonly text_hash: string;
  // JSON of an array of KnockoutKind.
  readonly kinds: string;
  // JSON of an array of positions in the read's knockouts.
  readonly settled: string;
  readonly created_at: string;
};

export type NewKnockoutCheck = KnockoutCheck & {
  readonly postingId: number;
  // The read it checks, "arrival" when left out.
  readonly kind?: DeepReadKind;
  readonly textHash: string;
  readonly createdAt: string;
};

// A second check of the same kind of read of one text adds nothing.
export function insertKnockoutCheck(
  database: Database,
  newCheck: NewKnockoutCheck,
): void {
  database
    .prepare(
      `INSERT INTO knockout_check
         (posting_id, kind, text_hash, kinds, settled, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .run(
      newCheck.postingId,
      newCheck.kind ?? "arrival",
      newCheck.textHash,
      JSON.stringify(newCheck.kinds),
      JSON.stringify(newCheck.settled),
      newCheck.createdAt,
    );
}

export function findKnockoutCheck(
  database: Database,
  postingId: number,
  textHash: string,
  kind: DeepReadKind = "arrival",
): KnockoutCheckRow | undefined {
  return database
    .prepare(
      `SELECT * FROM knockout_check
        WHERE posting_id = ? AND text_hash = ? AND kind = ?`,
    )
    .get(postingId, textHash, kind) as KnockoutCheckRow | undefined;
}

// The second model's check of the read's own kind and text.
export function checkOf(
  database: Database,
  {
    posting_id,
    text_hash,
    kind,
  }: Pick<DeepReadRow, "posting_id" | "text_hash" | "kind">,
): KnockoutCheck | undefined {
  const row = findKnockoutCheck(database, posting_id, text_hash, kind);
  if (row === undefined) {
    return undefined;
  }
  return {
    kinds: JSON.parse(row.kinds) as KnockoutCheck["kinds"],
    settled: JSON.parse(row.settled) as KnockoutCheck["settled"],
  };
}
