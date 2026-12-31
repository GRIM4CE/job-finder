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

const AGENCY_CHECK_MIGRATION = "0022-create-agency-check.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

function migrateTo(isAgencyCheckIncluded: boolean): void {
  const files = readMigrationFiles(MIGRATIONS_FOLDER).filter(
    (file) => isAgencyCheckIncluded || file.fileName < AGENCY_CHECK_MIGRATION,
  );
  applyMigrations(database, files);
}

const CALLS = [
  [1, "listing_reading", "anthropic", "claude-haiku-5-5", 2000, 500, 450, 1],
  [2, "location_check", "typesafe", "jev-1.14.0", 1000, 0, 42, 1],
  [3, "scoring", "anthropic", "claude-opus-5-5", null, null, 9000, null],
] as const;

function seedOldDatabase(): void {
  database.exec(`
    INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
      VALUES ('northwind|engineer', 'Engineer', 'Northwind Labs', '${AT}', '${AT}');
  `);
  const insert = database.prepare(
    `INSERT INTO model_call
       (id, feature, provider, model, input_tokens, output_tokens, cost_microdollars, posting_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const call of CALLS) {
    insert.run(...call, `2026-12-0${String(call[0])}T09:30:00.000Z`);
  }
}

function insertCall(feature: string): void {
  database.exec(
    `INSERT INTO model_call (feature, provider, model, cost_microdollars, created_at)
     VALUES ('${feature}', 'typesafe', 'jev-1.14.0', 42, '${AT}')`,
  );
}

describe("the agency check migration", () => {
  test("keeps every model_call row and id", () => {
    migrateTo(false);
    seedOldDatabase();
    const before = database
      .prepare("SELECT * FROM model_call ORDER BY id")
      .all();

    migrateTo(true);

    expect(
      database.prepare("SELECT * FROM model_call ORDER BY id").all(),
    ).toEqual(before);
    expect(before).toHaveLength(CALLS.length);
  });

  test("keeps the index on created_at and the next id", () => {
    migrateTo(false);
    seedOldDatabase();

    migrateTo(true);
    insertCall("agency_check");

    const indexes = database
      .prepare("PRAGMA index_list(model_call)")
      .all()
      .map((row) => row.name);
    expect(indexes).toEqual(["model_call_created_at"]);
    expect(
      database.prepare("SELECT max(id) AS id FROM model_call").get(),
    ).toEqual({ id: CALLS.length + 1 });
  });

  test("takes the feature agency_check and still refuses an unknown one", () => {
    migrateTo(true);

    for (const feature of [
      "agency_check",
      "listing_reading",
      "location_check",
      "scoring",
    ]) {
      expect(() => insertCall(feature)).not.toThrow();
    }
    expect(() => insertCall("salary_check")).toThrow(/CHECK/);
  });

  test("makes agency_check with one row for each posting and a 0 or 1 mark", () => {
    migrateTo(true);
    database.exec(`
      INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
        VALUES ('a|b', 'T', 'C', '${AT}', '${AT}');
    `);
    const insert = (postingId: number, isAgency: number) =>
      database.exec(
        `INSERT INTO agency_check (posting_id, is_agency, created_at)
         VALUES (${String(postingId)}, ${String(isAgency)}, '${AT}')`,
      );

    insert(1, 1);

    expect(() => insert(1, 0)).toThrow(/UNIQUE|PRIMARY/);
    expect(() => insert(2, 1)).toThrow(/FOREIGN KEY/);
    database.exec(
      `INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
       VALUES ('c|d', 'T', 'C', '${AT}', '${AT}')`,
    );
    expect(() => insert(2, 2)).toThrow(/CHECK/);
    expect(
      database
        .prepare("PRAGMA table_info(agency_check)")
        .all()
        .map((row) => row.name),
    ).toEqual(["posting_id", "is_agency", "created_at"]);
  });
});
