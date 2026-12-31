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
import { addCalledPosting } from "./model-call-state.ts";

const SAVE_READ_MIGRATION = "0030-add-save-read.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

function migrateTo(isSaveReadIncluded: boolean): void {
  const files = readMigrationFiles(MIGRATIONS_FOLDER).filter(
    (file) => isSaveReadIncluded || file.fileName < SAVE_READ_MIGRATION,
  );
  applyMigrations(database, files);
}

function rowsOf(table: string) {
  return database
    .prepare(`SELECT * FROM ${table} ORDER BY id`)
    .all()
    .map((row) => ({ ...row }));
}

function insertCall(feature: string): void {
  database.exec(
    `INSERT INTO model_call (feature, provider, model, cost_microdollars, posting_id, created_at)
     VALUES ('${feature}', 'anthropic', 'a-model', 42, 1, '${AT}')`,
  );
}

function insertRead(state: string, kind: string): void {
  database.exec(
    `INSERT INTO deep_read (posting_id, kind, state, model, skill_list_version, text_hash, created_at)
     VALUES (1, '${kind}', '${state}', 'a-model', 1, 'a-hash', '${AT}')`,
  );
}

function insertCheck(kind: string): void {
  database.exec(
    `INSERT INTO knockout_check (posting_id, kind, text_hash, kinds, settled, created_at)
     VALUES (1, '${kind}', 'a-hash', '[]', '[]', '${AT}')`,
  );
}

// A read in every state, an ask, a check and a call of every feature, with ids
// that leave gaps.
function seedOldRows(): void {
  addCalledPosting(database);
  database.exec(`
    INSERT INTO deep_read (id, posting_id, state, model, skill_list_version, text_hash, knockouts, created_at)
      VALUES (3, 1, 'done', 'a-model', 1, 'a-hash', '[]', '${AT}'),
             (5, 1, 'too_short', 'a-model', 1, 'a-short-hash', NULL, '${AT}'),
             (6, 1, 'over_budget', 'a-model', 1, 'a-hash', NULL, '${AT}'),
             (9, 1, 'failed', 'a-model', 1, 'a-hash', NULL, '${AT}');
    INSERT INTO ask (id, deep_read_id, position, name, is_other, kind, label, quotes)
      VALUES (7, 3, 0, 'React', 0, 'technology', 'required', '[]');
    INSERT INTO knockout_check (id, posting_id, text_hash, kinds, settled, created_at)
      VALUES (4, 1, 'a-hash', '["years"]', '[0]', '${AT}');
  `);
  for (const feature of [
    "agency_check",
    "deep_read",
    "knockout_check",
    "listing_reading",
    "location_check",
    "scoring",
  ]) {
    insertCall(feature);
  }
}

const TABLES = ["deep_read", "ask", "knockout_check", "model_call"];
const NO_FACTS = {
  kind: "arrival",
  framework_lead: null,
  job_group: null,
  clean_title: null,
};

describe("the save read migration", () => {
  test("keeps every read, ask, check and call with its id, and marks the reads and checks arrival", () => {
    migrateTo(false);
    seedOldRows();
    const [reads, asks, checks, calls] = TABLES.map(rowsOf);

    migrateTo(true);

    expect(rowsOf("deep_read")).toEqual(
      reads.map((read) => ({ ...read, ...NO_FACTS })),
    );
    expect(rowsOf("ask")).toEqual(asks);
    expect(rowsOf("knockout_check")).toEqual(
      checks.map((check) => ({ ...check, kind: "arrival" })),
    );
    expect(rowsOf("model_call")).toEqual(calls);
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    insertCall("deep_read_on_save");
    expect(rowsOf("model_call").at(-1)).toMatchObject({ id: 7 });
    expect(() => insertCall("salary_check")).toThrow(/CHECK/);
  });

  test("lets one posting hold a done read and a check of each kind for one text, and no second of a kind", () => {
    migrateTo(true);
    addCalledPosting(database);
    for (const kind of ["arrival", "save"]) {
      insertRead("done", kind);
      insertRead("too_short", kind);
      insertCheck(kind);
    }

    for (const kind of ["arrival", "save"]) {
      expect(() => insertRead("done", kind)).toThrow(/UNIQUE/);
      expect(() => insertRead("too_short", kind)).toThrow(/UNIQUE/);
      expect(() => insertCheck(kind)).toThrow(/UNIQUE/);
    }
    expect(() => insertRead("failed", "retry")).toThrow(/CHECK/);
  });
});
