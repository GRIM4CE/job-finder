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

const MIGRATION = "0021-allow-reposted-postings.sql";
const AT = "2026-12-10T09:30:00.000Z";
const REFERRING_TABLES = [
  "sighting",
  "saved_job",
  "listing",
  "model_call",
  "filter_verdict",
  "score",
];
const OTHER_TABLES = ["status_event", "profile_version"];

let database: Database;

function filesThrough(isMigrationIncluded: boolean) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isMigrationIncluded
      ? file.fileName <= MIGRATION
      : file.fileName < MIGRATION,
  );
}

function keys(): string[] {
  return (
    database.prepare("SELECT canonical_key FROM posting ORDER BY id").all() as {
      canonical_key: string;
    }[]
  ).map((row) => row.canonical_key);
}

function seedPostings(canonicalKeys: readonly string[]): void {
  const insert = database.prepare(
    "INSERT INTO posting (canonical_key, title, company, location, url, first_seen_at, last_seen_at) VALUES (?, 'T', 'C', 'Remote', 'https://jobs.example.com/a', ?, ?)",
  );
  for (const key of canonicalKeys) {
    insert.run(key, AT, AT);
  }
}

// Every table that refers to posting gets a row for posting 1.
function seedReferringRows(): void {
  database.exec(`
    INSERT INTO profile_version (body, created_at) VALUES ('Text', '${AT}');
    INSERT INTO sighting (posting_id, source, source_url, seen_at)
      VALUES (1, 'linkedin_alert', 'https://jobs.example.com/a', '${AT}');
    INSERT INTO saved_job (posting_id, status, closed_from, origin, saved_at, updated_at)
      VALUES (1, 'saved', NULL, 'app', '${AT}', '${AT}');
    INSERT INTO status_event (saved_job_id, from_status, to_status, at, recorded_at, note)
      VALUES (1, NULL, 'saved', '${AT}', '${AT}', NULL);
    INSERT INTO listing (posting_id, read_status, attempts, created_at)
      VALUES (1, 'read', 1, '${AT}');
    INSERT INTO model_call (feature, provider, model, cost_microdollars, posting_id, created_at)
      VALUES ('scoring', 'anthropic', 'a-model', 5, 1, '${AT}');
    INSERT INTO filter_verdict (posting_id, profile_version_id, rule, outcome, reason, created_at)
      VALUES (1, 1, 'closed', 'pass', 'Why.', '${AT}');
    INSERT INTO score (posting_id, profile_version_id, can_do, want_it, worth_applying, reasons, basis, model, created_at)
      VALUES (1, 1, 80, 80, 80, '{}', 'full_description', 'a-model', '${AT}');
  `);
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the reposted postings migration", () => {
  test("keeps every row of posting and of each table that refers to it, with the foreign keys sound", () => {
    applyMigrations(database, filesThrough(false));
    seedPostings(["acme|engineer", "acme|designer", "northwind|analyst"]);
    seedReferringRows();
    const postingsBefore = allRows(database, "posting");
    const tables = [...REFERRING_TABLES, ...OTHER_TABLES];
    const rowsBefore = tables.map((table) => allRows(database, table));

    expect(applyMigrations(database, filesThrough(true))).toEqual([MIGRATION]);

    expect(allRows(database, "posting")).toEqual(postingsBefore);
    expect(tables.map((table) => allRows(database, table))).toEqual(rowsBefore);
    for (const table of REFERRING_TABLES) {
      expect(allRows(database, table), table).toHaveLength(1);
      expect(
        database
          .prepare(`SELECT "table" FROM pragma_foreign_key_list('${table}')`)
          .all(),
        table,
      ).toContainEqual({ table: "posting" });
    }
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(database.prepare("PRAGMA foreign_keys").get()).toEqual({
      foreign_keys: 1,
    });
  });

  test("lets two postings share a key, and keeps company_key with its index and an index on the key", () => {
    applyMigrations(database, filesThrough(true));

    seedPostings(["acme|engineer", "acme|engineer"]);

    expect(keys()).toEqual(["acme|engineer", "acme|engineer"]);
    expect(
      database.prepare("SELECT company_key FROM posting ORDER BY id").all(),
    ).toEqual([{ company_key: "acme" }, { company_key: "acme" }]);
    const indexes = database
      .prepare("SELECT name FROM pragma_index_list('posting') ORDER BY name")
      .all();
    expect(indexes).toEqual([
      { name: "posting_canonical_key" },
      { name: "posting_company_key" },
    ]);
    expect(() =>
      database.exec("UPDATE posting SET company_key = 'other'"),
    ).toThrow();
  });

  test("takes the old job ending off a key of three parts, and nothing else", () => {
    applyMigrations(database, filesThrough(false));
    seedPostings([
      "acme|engineer|old job 12",
      "acme|engineer|old job 3",
      "acme|old job 5",
      "acme|engineer",
      "acme|staff|engineer|old job 7",
      "acme|engineer|old job",
      "acme|engineer|old job 4x",
      "acme|engineer|older job 4",
    ]);

    applyMigrations(database, filesThrough(true));

    expect(keys()).toEqual([
      "acme|engineer",
      "acme|engineer",
      "acme|old job 5",
      "acme|engineer",
      "acme|staff|engineer|old job 7",
      "acme|engineer|old job",
      "acme|engineer|old job 4x",
      "acme|engineer|older job 4",
    ]);
  });

  test("gives a posting that lost its ending the company_key of the same company", () => {
    applyMigrations(database, filesThrough(false));
    seedPostings(["copperline maps inc|ui engineer|old job 9"]);

    applyMigrations(database, filesThrough(true));

    expect(database.prepare("SELECT company_key FROM posting").all()).toEqual([
      { company_key: "copperline maps inc" },
    ]);
  });
});
