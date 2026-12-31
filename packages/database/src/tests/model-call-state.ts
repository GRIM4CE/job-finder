import type { Database } from "../database-connection.ts";
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
  readMigrationFiles,
} from "../migration-runner.ts";

const AT = "2026-12-10T09:30:00.000Z";

export function migrateBefore(database: Database, fileName: string): void {
  applyMigrations(
    database,
    readMigrationFiles(MIGRATIONS_FOLDER).filter(
      (file) => file.fileName < fileName,
    ),
  );
}

export function migrateFully(database: Database): void {
  applyMigrations(database, readMigrationFiles(MIGRATIONS_FOLDER));
}

export function callsOf(database: Database) {
  return database
    .prepare("SELECT * FROM model_call ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}

// Calls read before a full migration, as they read after it.
export function withNoCacheCounts(calls: readonly object[]) {
  return calls.map((call) => ({
    ...call,
    cache_write_tokens: null,
    cache_read_tokens: null,
  }));
}

// Posting 1, which the calls of `insertCall` name.
export function addCalledPosting(database: Database): void {
  database.exec(`
    INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
      VALUES ('northwind|engineer', 'Engineer', 'Northwind Labs', '${AT}', '${AT}');
  `);
}

export function insertCall(database: Database, feature: string): void {
  database.exec(
    `INSERT INTO model_call (feature, provider, model, input_tokens, output_tokens, cost_microdollars, posting_id, created_at)
     VALUES ('${feature}', 'anthropic', 'a-model', 7, 3, 42, 1, '${AT}')`,
  );
}

export function allRows(database: Database, table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
}
