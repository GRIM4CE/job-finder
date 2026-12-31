import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase } from "@job-finder/database/database-connection";
import { DATABASE_FILE_NAME, seedDatabase } from "../seed-database.ts";

const TOKEN_KEY_BYTES = 32;
const TOKEN_KEY_BYTE = 5;
export const SEED_TIMEOUT_MILLISECONDS = 90_000;

export type SeededDatabase = Awaited<ReturnType<typeof openSeededDatabase>>;

// The seed in a folder of its own, open, what reads it and what throws it away.
export async function openSeededDatabase() {
  const folder = mkdtempSync(path.join(tmpdir(), "job-finder-seed-"));
  await seedDatabase(
    folder,
    Buffer.alloc(TOKEN_KEY_BYTES, TOKEN_KEY_BYTE).toString("base64"),
  );
  const database = openDatabase(path.join(folder, DATABASE_FILE_NAME));
  const close = () => {
    database.close();
    rmSync(folder, { recursive: true, force: true });
  };
  const rowsOf = (sql: string): Record<string, unknown>[] =>
    database.prepare(sql).all();
  return { database, close, rowsOf };
}
