import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
  readMigrationFiles,
} from "../migration-runner.ts";
import { allRows } from "./model-call-state.ts";

const DISMISSED_MIGRATION = "0008-add-dismissed-status.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function migrateTo(isDismissedIncluded: boolean): void {
  const files = readMigrationFiles(MIGRATIONS_FOLDER).filter(
    (file) => isDismissedIncluded || file.fileName < DISMISSED_MIGRATION,
  );
  applyMigrations(database, files);
}

function seedOldDatabase(): void {
  database.exec(`
    INSERT INTO posting (canonical_key, title, company, location, url, first_seen_at, last_seen_at)
      VALUES ('a', 'Title a', 'Northwind Labs', 'Remote', 'https://jobs.example.com/a', '${AT}', '${AT}'),
             ('b', 'Title b', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}');
    INSERT INTO saved_job (id, posting_id, status, closed_from, origin, saved_at, updated_at)
      VALUES (7, 1, 'rejected', 'applied', 'app', '${AT}', '${AT}'),
             (9, 2, 'saved', NULL, 'import', '${AT}', '${AT}');
    INSERT INTO status_event (id, saved_job_id, from_status, to_status, at, recorded_at, note)
      VALUES (3, 7, NULL, 'saved', '${AT}', '${AT}', NULL),
             (4, 7, 'saved', 'applied', '${AT}', '${AT}', 'a note'),
             (5, 7, 'applied', 'rejected', '${AT}', '${AT}', NULL),
             (6, 9, NULL, 'saved', '${AT}', '${AT}', NULL);
  `);
}

function keysOf(table: string): string[] {
  const keys = database.prepare(`PRAGMA foreign_key_list(${table})`).all() as {
    table: string;
    from: string;
  }[];
  return keys.map((key) => `${key.from} -> ${key.table}`);
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the dismissed migration", () => {
  test("keeps every saved job and status event, with its id and values", () => {
    migrateTo(false);
    seedOldDatabase();
    const jobsBefore = allRows(database, "saved_job");
    const eventsBefore = allRows(database, "status_event");

    const applied = applyMigrations(
      database,
      readMigrationFiles(MIGRATIONS_FOLDER).filter(
        (file) => file.fileName <= DISMISSED_MIGRATION,
      ),
    );

    expect(applied).toEqual([DISMISSED_MIGRATION]);
    expect(allRows(database, "saved_job")).toEqual(jobsBefore);
    expect(allRows(database, "status_event")).toEqual(eventsBefore);
    expect(jobsBefore).toHaveLength(2);
    expect(eventsBefore).toHaveLength(4);
  });

  test("leaves no foreign key broken, and keeps the keys, the unique posting and the index", () => {
    migrateTo(false);
    seedOldDatabase();

    migrateTo(true);

    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(keysOf("saved_job")).toEqual(["posting_id -> posting"]);
    expect(keysOf("status_event")).toEqual(["saved_job_id -> saved_job"]);
    const indexNames = (
      database.prepare("PRAGMA index_list(status_event)").all() as {
        name: string;
      }[]
    ).map((index) => index.name);
    expect(indexNames).toContain("status_event_saved_job");
    expect(() =>
      database.exec(
        `INSERT INTO saved_job (posting_id, status, origin, saved_at, updated_at)
         VALUES (1, 'saved', 'app', '${AT}', '${AT}')`,
      ),
    ).toThrow(/UNIQUE/);
    expect(() =>
      database.exec(
        `INSERT INTO status_event (saved_job_id, to_status, at, recorded_at)
         VALUES (999, 'saved', '${AT}', '${AT}')`,
      ),
    ).toThrow(/FOREIGN KEY/);
  });

  test("still refuses to delete a saved job that has history", () => {
    migrateTo(false);
    seedOldDatabase();
    migrateTo(true);

    expect(() => database.exec("DELETE FROM saved_job WHERE id = 7")).toThrow(
      /FOREIGN KEY/,
    );
  });

  test("allows dismissed as a status and in the history, and still refuses another word", () => {
    migrateTo(false);
    seedOldDatabase();
    migrateTo(true);

    database.exec("UPDATE saved_job SET status = 'dismissed' WHERE id = 9");
    database.exec(
      `INSERT INTO status_event (saved_job_id, from_status, to_status, at, recorded_at)
       VALUES (9, 'saved', 'dismissed', '${AT}', '${AT}')`,
    );

    expect(() =>
      database.exec("UPDATE saved_job SET status = 'archived' WHERE id = 9"),
    ).toThrow(/CHECK/);
    expect(() =>
      database.exec(
        "UPDATE saved_job SET closed_from = 'dismissed' WHERE id = 9",
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      database.exec(
        `INSERT INTO status_event (saved_job_id, from_status, to_status, at, recorded_at)
         VALUES (9, 'archived', 'saved', '${AT}', '${AT}')`,
      ),
    ).toThrow(/CHECK/);
  });

  test("is not applied twice", () => {
    migrateTo(true);

    expect(
      applyMigrations(database, readMigrationFiles(MIGRATIONS_FOLDER)),
    ).toEqual([]);
  });
});
