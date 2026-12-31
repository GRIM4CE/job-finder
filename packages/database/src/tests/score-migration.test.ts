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

const SCORE_MIGRATION = "0013-create-score.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function filesThrough(isScoreIncluded: boolean) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isScoreIncluded
      ? file.fileName <= SCORE_MIGRATION
      : file.fileName < SCORE_MIGRATION,
  );
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

// The migration queues a score for 1, 8 and 10. Of the others, 2 is saved, 3
// dismissed, 4 waiting, 5 missing, 6 filtered, 7 without a verdict, and 9 both
// passed and filtered.
function seedOldDatabase(): void {
  const postings = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    .map(
      (id) =>
        `('posting-${String(id)}', 'Title ${String(id)}', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}')`,
    )
    .join(", ");
  const verdict = (postingId: number, rule: string, outcome: string) =>
    `(${String(postingId)}, '${rule}', '${outcome}', 'Why.', '${AT}')`;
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
             (7, 'read', 1, '${AT}'), (8, 'read', 1, '${AT}'),
             (9, 'read', 1, '${AT}'), (10, 'read', 1, '${AT}');
    INSERT INTO filter_verdict (posting_id, rule, outcome, reason, created_at)
      VALUES ${[
        verdict(1, "closed", "pass"),
        verdict(2, "closed", "pass"),
        verdict(3, "closed", "pass"),
        verdict(6, "closed", "filtered"),
        verdict(6, "salary", "pass"),
        verdict(8, "closed", "pass"),
        verdict(8, "salary", "pass"),
        verdict(9, "closed", "pass"),
        verdict(9, "salary", "filtered"),
        verdict(10, "closed", "pass"),
      ].join(", ")};
  `);
}

function addProfile(): void {
  database.exec(
    `INSERT INTO profile_version (body, created_at) VALUES ('Text', '${AT}')`,
  );
}

function scoreTasks() {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'score_posting' ORDER BY id")
    .all() as { payload: string; run_after: string; created_at: string }[];
}

describe("the score migration", () => {
  test("with a profile, queues a score_posting task, due at once, for each unsaved posting that has a read listing and only passing verdicts", () => {
    applyMigrations(database, filesThrough(false));
    seedOldDatabase();
    addProfile();

    expect(applyMigrations(database, filesThrough(true))).toEqual([
      SCORE_MIGRATION,
    ]);

    const tasks = scoreTasks();
    expect(tasks).toMatchObject([
      { payload: '{"postingId":1}', status: "queued", attempts: 0 },
      { payload: '{"postingId":8}', status: "queued", attempts: 0 },
      { payload: '{"postingId":10}', status: "queued", attempts: 0 },
    ]);
    for (const task of tasks) {
      expect(task.run_after).toBe(task.created_at);
      expect(task.created_at).toMatch(/^\d{4}-\d\d-\d\dT[\d:]{8}\.\d{3}Z$/);
    }
    expect(database.prepare("SELECT count(*) AS c FROM task").get()).toEqual({
      c: 3,
    });
  });

  test("queues nothing when no profile has been saved", () => {
    applyMigrations(database, filesThrough(false));
    seedOldDatabase();

    applyMigrations(database, filesThrough(true));

    expect(database.prepare("SELECT * FROM task").all()).toEqual([]);
    expect(database.prepare("SELECT * FROM score").all()).toEqual([]);
  });

  test("leaves an empty database with an empty score table and no task", () => {
    applyMigrations(database, filesThrough(true));

    expect(database.prepare("SELECT * FROM score").all()).toEqual([]);
    expect(database.prepare("SELECT * FROM task").all()).toEqual([]);
  });

  test("limits each number to 0 to 100 and the basis, names real rows, and refuses a second score for one posting and version", () => {
    applyMigrations(database, filesThrough(true));
    database.exec(`
      INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
        VALUES ('a', 'T', 'C', '${AT}', '${AT}');
      INSERT INTO profile_version (body, created_at) VALUES ('Text', '${AT}'), ('More', '${AT}');
    `);
    const insert = (
      numbers: string,
      version = 1,
      basis = "full_description",
      postingId = 1,
    ) =>
      database.exec(
        `INSERT INTO score (posting_id, profile_version_id, can_do, want_it, worth_applying, reasons, basis, model, created_at)
         VALUES (${String(postingId)}, ${String(version)}, ${numbers}, '{}', '${basis}', 'claude-opus-5-5', '${AT}')`,
      );

    insert("0, 100, 50");
    insert("1, 2, 3", 2);

    expect(() => insert("1, 2, 3")).toThrow(/UNIQUE/);
    expect(() => insert("101, 2, 3", 3)).toThrow(/CHECK/);
    expect(() => insert("1, -1, 3", 3)).toThrow(/CHECK/);
    expect(() => insert("1, 2, 101", 3)).toThrow(/CHECK/);
    expect(() => insert("1, 2, 3", 3, "title")).toThrow(/CHECK/);
    expect(() => insert("1, 2, 3", 3, "full_description", 99)).toThrow(
      /FOREIGN KEY/,
    );
    expect(() => insert("1, 2, 3", 99)).toThrow(/FOREIGN KEY/);
  });
});
