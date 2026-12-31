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

const LISTING_MIGRATION = "0009-create-listing.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function filesThrough(isListingIncluded: boolean) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isListingIncluded
      ? file.fileName <= LISTING_MIGRATION
      : file.fileName < LISTING_MIGRATION,
  );
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

function seedOldDatabase(): void {
  database.exec(`
    INSERT INTO posting (canonical_key, title, company, location, url, first_seen_at, last_seen_at)
      VALUES ('unsaved-1', 'Title 1', 'Northwind Labs', NULL, 'https://jobs.example.com/1', '${AT}', '${AT}'),
             ('saved', 'Title 2', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}'),
             ('dismissed', 'Title 3', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}'),
             ('unsaved-2', 'Title 4', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}');
    INSERT INTO saved_job (posting_id, status, closed_from, origin, saved_at, updated_at)
      VALUES (2, 'saved', NULL, 'app', '${AT}', '${AT}'),
             (3, 'dismissed', 'saved', 'app', '${AT}', '${AT}');
  `);
}

describe("the listing migration", () => {
  test("gives each posting that is not a saved job a waiting listing and a read_listing task due at once", () => {
    applyMigrations(database, filesThrough(false));
    seedOldDatabase();

    expect(applyMigrations(database, filesThrough(true))).toEqual([
      LISTING_MIGRATION,
    ]);

    const listings = database
      .prepare("SELECT posting_id, read_status, attempts FROM listing")
      .all();
    expect(listings).toEqual([
      { posting_id: 1, read_status: "waiting", attempts: 0 },
      { posting_id: 4, read_status: "waiting", attempts: 0 },
    ]);
    const tasks = database.prepare("SELECT * FROM task ORDER BY id").all() as {
      run_after: string;
      created_at: string;
    }[];
    expect(tasks).toMatchObject([
      { kind: "read_listing", payload: '{"postingId":1}', status: "queued" },
      { kind: "read_listing", payload: '{"postingId":4}', status: "queued" },
    ]);
    for (const task of tasks) {
      expect(task.run_after).toBe(task.created_at);
      expect(task.created_at).toMatch(/^\d{4}-\d\d-\d\dT[\d:]{8}\.\d{3}Z$/);
    }
  });

  test("gives a saved job and a dismissed job no listing and no task", () => {
    applyMigrations(database, filesThrough(false));
    seedOldDatabase();

    applyMigrations(database, filesThrough(true));

    const postingIds = (
      database.prepare("SELECT posting_id FROM listing").all() as {
        posting_id: number;
      }[]
    ).map((row) => row.posting_id);
    expect(postingIds).not.toContain(2);
    expect(postingIds).not.toContain(3);
    expect(database.prepare("SELECT count(*) AS c FROM task").get()).toEqual({
      c: 2,
    });
  });

  test("gives an empty database an empty listing table, with its unique posting and its checks", () => {
    applyMigrations(database, filesThrough(true));

    expect(database.prepare("SELECT * FROM listing").all()).toEqual([]);
    expect(database.prepare("SELECT * FROM task").all()).toEqual([]);
    database.exec(
      `INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
       VALUES ('a', 'T', 'C', '${AT}', '${AT}')`,
    );
    database.exec(
      `INSERT INTO listing (posting_id, read_status, created_at) VALUES (1, 'waiting', '${AT}')`,
    );
    expect(() =>
      database.exec(
        `INSERT INTO listing (posting_id, read_status, created_at) VALUES (1, 'waiting', '${AT}')`,
      ),
    ).toThrow(/UNIQUE/);
    expect(() =>
      database.exec("UPDATE listing SET read_status = 'done'"),
    ).toThrow(/CHECK/);
    expect(() => database.exec("UPDATE listing SET reader = 'bing'")).toThrow(
      /CHECK/,
    );
    expect(() =>
      database.exec("UPDATE listing SET salary_period = 'month'"),
    ).toThrow(/CHECK/);
  });
});
