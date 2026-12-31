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

const KNOCKOUT_CHECK_MIGRATION = "0028-create-knockout-check.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

function migrateTo(isKnockoutCheckIncluded: boolean): void {
  const files = readMigrationFiles(MIGRATIONS_FOLDER).filter(
    (file) =>
      isKnockoutCheckIncluded || file.fileName < KNOCKOUT_CHECK_MIGRATION,
  );
  applyMigrations(database, files);
}

function insertCall(feature: string): void {
  database.exec(
    `INSERT INTO model_call (feature, provider, model, cost_microdollars, posting_id, created_at)
     VALUES ('${feature}', 'typesafe', 'a-model', 42, 1, '${AT}')`,
  );
}

function calls() {
  return database.prepare("SELECT * FROM model_call ORDER BY id").all();
}

describe("the knockout check migration", () => {
  test("keeps every model_call row and id, the index and the next id", () => {
    migrateTo(false);
    addCalledPosting(database);
    for (const feature of [
      "agency_check",
      "deep_read",
      "listing_reading",
      "location_check",
      "scoring",
    ]) {
      insertCall(feature);
    }
    const before = calls();

    migrateTo(true);

    expect(before).toHaveLength(5);
    expect(calls()).toEqual(before);
    insertCall("knockout_check");
    expect(calls().at(-1)).toMatchObject({ id: 6, feature: "knockout_check" });
    expect(() => insertCall("salary_check")).toThrow(/CHECK/);
    expect(
      database
        .prepare("PRAGMA index_list(model_call)")
        .all()
        .map((row) => row.name),
    ).toEqual(["model_call_created_at"]);
  });
});
