import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import {
  applyMigrations,
  migrateDatabase,
  readMigrationFiles,
} from "../migration-runner.ts";

const ISO_UTC_WITH_MILLISECONDS =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

let folder: string;
let database: Database;

function writeMigration(fileName: string, sql: string): void {
  writeFileSync(path.join(folder, fileName), sql);
}

function appliedRows(): { file_name: string; applied_at: string }[] {
  return database
    .prepare("SELECT file_name, applied_at FROM schema_migration ORDER BY id")
    .all() as { file_name: string; applied_at: string }[];
}

function schemaSnapshot(): unknown[] {
  return database
    .prepare("SELECT type, name, sql FROM sqlite_schema ORDER BY name")
    .all();
}

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-migrations-"));
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
  rmSync(folder, { recursive: true, force: true });
});

describe("the migration runner", () => {
  test("applies the files in number order and records each", () => {
    writeMigration("0002-add-color.sql", "ALTER TABLE thing ADD color TEXT;");
    writeMigration("0010-add-size.sql", "ALTER TABLE thing ADD size TEXT;");
    writeMigration("0001-create-thing.sql", "CREATE TABLE thing (id INTEGER);");

    const applied = migrateDatabase(database, folder);

    const expected = [
      "0001-create-thing.sql",
      "0002-add-color.sql",
      "0010-add-size.sql",
    ];
    expect(applied).toEqual(expected);
    const rows = appliedRows();
    expect(rows.map((row) => row.file_name)).toEqual(expected);
    for (const row of rows) {
      expect(row.applied_at).toMatch(ISO_UTC_WITH_MILLISECONDS);
    }
    const columns = database.prepare("PRAGMA table_info(thing)").all();
    expect(columns.map((column) => column.name)).toEqual([
      "id",
      "color",
      "size",
    ]);
  });

  test("a second run applies nothing and changes nothing", () => {
    writeMigration("0001-create-thing.sql", "CREATE TABLE thing (id INTEGER);");
    writeMigration("0002-add-color.sql", "ALTER TABLE thing ADD color TEXT;");
    migrateDatabase(database, folder);
    const schemaBefore = schemaSnapshot();
    const rowsBefore = appliedRows();

    expect(migrateDatabase(database, folder)).toEqual([]);
    expect(schemaSnapshot()).toEqual(schemaBefore);
    expect(appliedRows()).toEqual(rowsBefore);
  });

  test("applies only the files added since the last run", () => {
    writeMigration("0001-create-thing.sql", "CREATE TABLE thing (id INTEGER);");
    migrateDatabase(database, folder);
    writeMigration("0002-add-color.sql", "ALTER TABLE thing ADD color TEXT;");

    expect(migrateDatabase(database, folder)).toEqual(["0002-add-color.sql"]);
    expect(appliedRows().map((row) => row.file_name)).toEqual([
      "0001-create-thing.sql",
      "0002-add-color.sql",
    ]);
  });

  test("rolls back a failing file, records nothing for it and throws", () => {
    writeMigration("0001-create-thing.sql", "CREATE TABLE thing (id INTEGER);");
    writeMigration(
      "0002-break.sql",
      "CREATE TABLE half (id INTEGER); INSERT INTO missing VALUES (1);",
    );

    expect(() => migrateDatabase(database, folder)).toThrow(/missing/);
    expect(appliedRows().map((row) => row.file_name)).toEqual([
      "0001-create-thing.sql",
    ]);
    const half = database
      .prepare("SELECT name FROM sqlite_schema WHERE name = 'half'")
      .get();
    expect(half).toBeUndefined();
  });

  test("refuses an SQL file whose name breaks the naming rule", () => {
    writeMigration("1-create-thing.sql", "CREATE TABLE thing (id INTEGER);");
    expect(() => readMigrationFiles(folder)).toThrow(/1-create-thing\.sql/);
  });

  test("records the time it was given, as ISO 8601 UTC", () => {
    const appliedAt = new Date("2026-12-09T21:40:26.000Z");
    applyMigrations(
      database,
      [{ fileName: "0001-create-thing.sql", sql: "CREATE TABLE thing (id);" }],
      () => appliedAt,
    );
    expect(appliedRows()).toEqual([
      {
        file_name: "0001-create-thing.sql",
        applied_at: "2026-12-09T21:40:26.000Z",
      },
    ]);
  });
});

const RACING_PROCESS_COUNT = 2;
const RACE_ROUNDS = 5;
const RUN_MIGRATIONS_SCRIPT = `
  const { openDatabase } = await import(process.argv[1]);
  const { migrateDatabase } = await import(process.argv[2]);
  const database = openDatabase(process.argv[3]);
  migrateDatabase(database, process.argv[4]);
  database.close();
`;

function runMigrationsInNewProcess(
  databasePath: string,
): Promise<{ status: number | null; errorText: string }> {
  const source = (name: string): string =>
    pathToFileURL(path.join(import.meta.dirname, "..", name)).href;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      RUN_MIGRATIONS_SCRIPT,
      source("database-connection.ts"),
      source("migration-runner.ts"),
      databasePath,
      folder,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let errorText = "";
  child.stderr.on("data", (chunk: Buffer) => {
    errorText += chunk.toString();
  });
  return new Promise((resolve) => {
    child.on("close", (status) => {
      resolve({ status, errorText });
    });
  });
}

describe("two processes migrating one new file at the same moment", () => {
  test("both finish with status 0 and the file holds each migration once", async () => {
    writeMigration("0001-create-thing.sql", "CREATE TABLE thing (id INTEGER);");
    writeMigration("0002-add-color.sql", "ALTER TABLE thing ADD color TEXT;");

    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const databasePath = path.join(folder, `race-${String(round)}.sqlite`);
      const results = await Promise.all(
        Array.from({ length: RACING_PROCESS_COUNT }, () =>
          runMigrationsInNewProcess(databasePath),
        ),
      );
      expect(results.map((result) => result.errorText)).toEqual(
        results.map(() => ""),
      );
      expect(results.map((result) => result.status)).toEqual(
        results.map(() => 0),
      );
      const opened = openDatabase(databasePath);
      const rows = opened
        .prepare("SELECT file_name FROM schema_migration ORDER BY id")
        .all();
      opened.close();
      expect(rows.map((row) => row.file_name)).toEqual([
        "0001-create-thing.sql",
        "0002-add-color.sql",
      ]);
    }
  });
});
