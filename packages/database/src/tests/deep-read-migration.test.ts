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

const DEEP_READ_MIGRATION = "0027-create-deep-read.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

function migrateTo(isDeepReadIncluded: boolean): void {
  const files = readMigrationFiles(MIGRATIONS_FOLDER).filter(
    (file) => isDeepReadIncluded || file.fileName < DEEP_READ_MIGRATION,
  );
  applyMigrations(database, files);
}

function insertCall(feature: string): void {
  database.exec(
    `INSERT INTO model_call (feature, provider, model, cost_microdollars, posting_id, created_at)
     VALUES ('${feature}', 'anthropic', 'a-model', 42, 1, '${AT}')`,
  );
}

function calls() {
  return database.prepare("SELECT * FROM model_call ORDER BY id").all();
}

function insertRead(state: string, textHash = "a-hash"): void {
  database.exec(
    `INSERT INTO deep_read (posting_id, state, model, skill_list_version, text_hash, created_at)
     VALUES (1, '${state}', 'a-model', 1, '${textHash}', '${AT}')`,
  );
}

describe("the deep read migration", () => {
  test("keeps every model_call row and id, the index and the next id", () => {
    migrateTo(false);
    addCalledPosting(database);
    for (const feature of [
      "agency_check",
      "listing_reading",
      "location_check",
      "scoring",
    ]) {
      insertCall(feature);
    }
    const before = calls();

    migrateTo(true);

    expect(before).toHaveLength(4);
    expect(calls()).toEqual(before);
    insertCall("deep_read");
    expect(calls().at(-1)).toMatchObject({ id: 5, feature: "deep_read" });
    expect(() => insertCall("salary_check")).toThrow(/CHECK/);
    expect(
      database
        .prepare("PRAGMA index_list(model_call)")
        .all()
        .map((row) => row.name),
    ).toEqual(["model_call_created_at"]);
  });

  test("allows the four states of a read and refuses any other", () => {
    migrateTo(true);
    addCalledPosting(database);

    for (const state of ["done", "too_short", "over_budget", "failed"]) {
      expect(() => insertRead(state)).not.toThrow();
    }
    expect(() => insertRead("waiting")).toThrow(/CHECK/);
  });

  test("refuses a second done read and a second too_short read of one text, and allows the other states again", () => {
    migrateTo(true);
    addCalledPosting(database);

    for (const state of ["done", "too_short"]) {
      insertRead(state);
      expect(() => insertRead(state)).toThrow(/UNIQUE/);
      expect(() => insertRead(state, "another-hash")).not.toThrow();
    }
    for (const state of ["over_budget", "failed"]) {
      insertRead(state);
      expect(() => insertRead(state)).not.toThrow();
    }
  });
});
