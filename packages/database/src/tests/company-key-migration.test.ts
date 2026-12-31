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

const MIGRATION = "0018-add-company-key.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function filesThrough(isMigrationIncluded: boolean) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isMigrationIncluded
      ? file.fileName <= MIGRATION
      : file.fileName < MIGRATION,
  );
}

function insertKey(key: string): void {
  database
    .prepare(
      "INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at) VALUES (?, 'T', 'C', ?, ?)",
    )
    .run(key, AT, AT);
}

function companyKeys(): string[] {
  return (
    database.prepare("SELECT company_key FROM posting ORDER BY id").all() as {
      company_key: string;
    }[]
  ).map((row) => row.company_key);
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the company key migration", () => {
  test("keeps every row and gives each its company_key from its canonical_key", () => {
    applyMigrations(database, filesThrough(false));
    insertKey("copperline maps inc|ui engineer");
    insertKey("northwind labs|frontend engineer|extra");
    insertKey("oneword");

    expect(applyMigrations(database, filesThrough(true))).toEqual([MIGRATION]);

    expect(
      database.prepare("SELECT canonical_key FROM posting ORDER BY id").all(),
    ).toEqual([
      { canonical_key: "copperline maps inc|ui engineer" },
      { canonical_key: "northwind labs|frontend engineer|extra" },
      { canonical_key: "oneword" },
    ]);
    expect(companyKeys()).toEqual([
      "copperline maps inc",
      "northwind labs",
      "oneword",
    ]);
  });

  test("gives a posting added afterward its company_key with nothing writing it, and indexes it", () => {
    applyMigrations(database, filesThrough(true));

    insertKey("harborlight|designer");

    expect(companyKeys()).toEqual(["harborlight"]);
    expect(
      database
        .prepare(
          "SELECT name FROM pragma_index_list('posting') WHERE name = 'posting_company_key'",
        )
        .all(),
    ).toHaveLength(1);
    expect(() =>
      database.exec("UPDATE posting SET company_key = 'other'"),
    ).toThrow();
  });
});
