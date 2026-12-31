import type { Database } from "../database-connection.ts";

export type ReadComparisonRow = {
  readonly id: number;
  // The save read.
  readonly deep_read_id: number;
  readonly earlier_read_id: number;
  readonly must_have_count: number;
  readonly missed_must_haves: number;
  readonly missed_knockouts: number;
  readonly created_at: string;
};

export type NewReadComparison = {
  readonly deepReadId: number;
  readonly earlierReadId: number;
  readonly mustHaveCount: number;
  readonly missedMustHaves: number;
  readonly missedKnockouts: number;
  readonly createdAt: string;
};

export function insertReadComparison(
  database: Database,
  comparison: NewReadComparison,
): void {
  database
    .prepare(
      `INSERT INTO read_comparison
         (deep_read_id, earlier_read_id, must_have_count, missed_must_haves,
          missed_knockouts, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      comparison.deepReadId,
      comparison.earlierReadId,
      comparison.mustHaveCount,
      comparison.missedMustHaves,
      comparison.missedKnockouts,
      comparison.createdAt,
    );
}

export function findReadComparison(
  database: Database,
  deepReadId: number,
): ReadComparisonRow | undefined {
  return database
    .prepare("SELECT * FROM read_comparison WHERE deep_read_id = ?")
    .get(deepReadId) as ReadComparisonRow | undefined;
}
