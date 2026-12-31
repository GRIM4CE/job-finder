import type { Database } from "../database-connection.ts";

export type BankSourceRow = {
  readonly id: number;
  readonly address: string;
  readonly saved_at: string;
};

const SOURCE_ID = 1;

export function getBankSource(database: Database): BankSourceRow | undefined {
  return database
    .prepare("SELECT * FROM bank_source WHERE id = ?")
    .get(SOURCE_ID) as BankSourceRow | undefined;
}

export function saveBankSource(
  database: Database,
  address: string,
  savedAt: string,
): void {
  database
    .prepare(
      `INSERT INTO bank_source (id, address, saved_at) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE
         SET address = excluded.address, saved_at = excluded.saved_at`,
    )
    .run(SOURCE_ID, address, savedAt);
}
