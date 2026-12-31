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

const FILTER_MIGRATION = "0012-create-filter-verdict.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function filesThrough(isFilterIncluded: boolean) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isFilterIncluded
      ? file.fileName <= FILTER_MIGRATION
      : file.fileName < FILTER_MIGRATION,
  );
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

// Seven postings: 1 read and unsaved, 2 read and saved, 3 read and dismissed,
// 4 waiting, 5 missing, 6 read and unsaved, 7 read and closed (a gone page).
function seedOldDatabase(): void {
  const postings = [1, 2, 3, 4, 5, 6, 7]
    .map(
      (id) =>
        `('posting-${String(id)}', 'Title ${String(id)}', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}')`,
    )
    .join(", ");
  database.exec(`
    INSERT INTO posting (canonical_key, title, company, location, url, first_seen_at, last_seen_at)
      VALUES ${postings};
    INSERT INTO saved_job (posting_id, status, closed_from, origin, saved_at, updated_at)
      VALUES (2, 'saved', NULL, 'app', '${AT}', '${AT}'),
             (3, 'dismissed', 'saved', 'app', '${AT}', '${AT}');
    INSERT INTO listing (posting_id, read_status, attempts, created_at)
      VALUES (1, 'read', 1, '${AT}'), (2, 'read', 1, '${AT}'),
             (3, 'read', 1, '${AT}'), (4, 'waiting', 0, '${AT}'),
             (5, 'missing', 4, '${AT}'), (6, 'read', 1, '${AT}'),
             (7, 'read', 1, '${AT}');
  `);
}

function filterTasks() {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'filter_posting' ORDER BY id")
    .all() as { payload: string; run_after: string; created_at: string }[];
}

describe("the filter verdict migration", () => {
  test("queues a filter_posting task, due at once, for each unsaved posting with a read listing, and for none else", () => {
    applyMigrations(database, filesThrough(false));
    seedOldDatabase();

    expect(applyMigrations(database, filesThrough(true))).toEqual([
      FILTER_MIGRATION,
    ]);

    const tasks = filterTasks();
    expect(tasks).toMatchObject([
      { payload: '{"postingId":1}', status: "queued", attempts: 0 },
      { payload: '{"postingId":6}', status: "queued", attempts: 0 },
      { payload: '{"postingId":7}', status: "queued", attempts: 0 },
    ]);
    for (const task of tasks) {
      expect(task.run_after).toBe(task.created_at);
      expect(task.created_at).toMatch(/^\d{4}-\d\d-\d\dT[\d:]{8}\.\d{3}Z$/);
    }
    expect(database.prepare("SELECT count(*) AS c FROM task").get()).toEqual({
      c: 3,
    });
  });

  test("leaves an empty database with an empty filter_verdict table and no task", () => {
    applyMigrations(database, filesThrough(true));

    expect(database.prepare("SELECT * FROM filter_verdict").all()).toEqual([]);
    expect(database.prepare("SELECT * FROM task").all()).toEqual([]);
  });

  test("limits the rule and the outcome, and refuses a second verdict for one posting, rule and version, with or without a profile version", () => {
    applyMigrations(database, filesThrough(true));
    database.exec(`
      INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
        VALUES ('a', 'T', 'C', '${AT}', '${AT}');
      INSERT INTO profile_version (body, created_at) VALUES ('Text', '${AT}');
    `);
    const insert = (rule: string, outcome: string, version: string) =>
      database.exec(
        `INSERT INTO filter_verdict (posting_id, profile_version_id, rule, outcome, reason, created_at)
         VALUES (1, ${version}, '${rule}', '${outcome}', 'Why.', '${AT}')`,
      );

    insert("salary", "pass", "1");
    insert("salary", "pass", "NULL");
    insert("closed", "filtered", "NULL");
    insert("location", "pass", "NULL");

    expect(() => insert("salary", "filtered", "1")).toThrow(/UNIQUE/);
    expect(() => insert("salary", "filtered", "NULL")).toThrow(/UNIQUE/);
    expect(() => insert("pay", "pass", "1")).toThrow(/CHECK/);
    expect(() => insert("salary", "maybe", "1")).toThrow(/CHECK/);
    expect(() =>
      database.exec(
        `INSERT INTO filter_verdict (posting_id, rule, outcome, reason, created_at)
         VALUES (99, 'salary', 'pass', 'Why.', '${AT}')`,
      ),
    ).toThrow(/FOREIGN KEY/);
  });

  test("the runner applies a file numbered below ones already applied, as it would a later issue's 0023", () => {
    const files = readMigrationFiles(MIGRATIONS_FOLDER);
    const lowerFile = files.find((file) => file.fileName.startsWith("0023-"));
    expect(lowerFile).toBeDefined();
    applyMigrations(
      database,
      files.filter((file) => file !== lowerFile),
    );

    const applied = applyMigrations(database, files);

    expect(applied).toEqual([lowerFile?.fileName]);
  });
});
