import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Database, runInTransaction } from "./database-connection.ts";

export type MigrationFile = {
  readonly fileName: string;
  readonly sql: string;
};

// Next.js bundles this file, so import.meta.dirname is not set there, but
// import.meta.url still names where the file sits in the server's tree.
export const MIGRATIONS_FOLDER = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "migrations",
);

const MIGRATION_FILE_NAME = /^\d{4}-[a-z0-9]+(-[a-z0-9]+)*\.sql$/;
const SQL_EXTENSION = ".sql";

const CREATE_MIGRATION_TABLE = `
  CREATE TABLE IF NOT EXISTS schema_migration (
    id INTEGER PRIMARY KEY,
    file_name TEXT NOT NULL UNIQUE,
    applied_at TEXT NOT NULL
  )
`;

export function readMigrationFiles(folder: string): MigrationFile[] {
  const fileNames = readdirSync(folder)
    .filter((fileName) => fileName.endsWith(SQL_EXTENSION))
    .toSorted();
  const misnamed = fileNames.filter(
    (fileName) => !MIGRATION_FILE_NAME.test(fileName),
  );
  if (misnamed.length > 0) {
    throw new Error(
      `Migration files must be named with a four-digit number and kebab-case words: ${misnamed.join(", ")}`,
    );
  }
  return fileNames.map((fileName) => ({
    fileName,
    sql: readFileSync(path.join(folder, fileName), "utf8"),
  }));
}

function isApplied(database: Database, fileName: string): boolean {
  return (
    database
      .prepare("SELECT 1 FROM schema_migration WHERE file_name = ?")
      .get(fileName) !== undefined
  );
}

function applyMigration(
  database: Database,
  migration: MigrationFile,
  now: () => Date,
): boolean {
  return runInTransaction(database, () => {
    if (isApplied(database, migration.fileName)) {
      return false;
    }
    database.exec(migration.sql);
    database
      .prepare(
        "INSERT INTO schema_migration (file_name, applied_at) VALUES (?, ?)",
      )
      .run(migration.fileName, now().toISOString());
    return true;
  });
}

// Whether a file has run is checked inside its transaction: a second process
// that starts at the same moment waits for the first, then finds the file
// applied.
export function applyMigrations(
  database: Database,
  migrations: readonly MigrationFile[],
  now: () => Date = () => new Date(),
): string[] {
  database.exec(CREATE_MIGRATION_TABLE);
  const applied: string[] = [];
  const ordered = migrations.toSorted((first, second) =>
    first.fileName.localeCompare(second.fileName),
  );
  for (const migration of ordered) {
    if (applyMigration(database, migration, now)) {
      applied.push(migration.fileName);
    }
  }
  return applied;
}

export function migrateDatabase(
  database: Database,
  migrationsFolder: string,
): string[] {
  return applyMigrations(database, readMigrationFiles(migrationsFolder));
}
