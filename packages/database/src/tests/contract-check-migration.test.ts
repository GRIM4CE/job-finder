import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import {
  addCalledPosting,
  allRows,
  callsOf,
  insertCall,
  migrateBefore,
  migrateFully,
  withNoCacheCounts,
} from "./model-call-state.ts";

const CONTRACT_CHECK_MIGRATION = "0051-create-contract-check.sql";
const AT = "2026-12-30T09:30:00.000Z";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

// Every feature the table took before, one row each.
const OLD_FEATURES = [
  "agency_check",
  "bullet_grading",
  "deep_read",
  "deep_read_on_save",
  "knockout_check",
  "listing_reading",
  "location_check",
  "profile_filtering",
  "resume_review",
  "scoring",
  "skill_name_grouping",
];

function seedOldDatabase(): void {
  addCalledPosting(database);
  database.exec(
    "INSERT INTO search_setting (id, is_hiding_agencies) VALUES (1, 1)",
  );
  for (const feature of OLD_FEATURES) {
    insertCall(database, feature);
  }
}

describe("the contract check migration", () => {
  test("keeps the setting there was, with Hide contracts off", () => {
    migrateBefore(database, CONTRACT_CHECK_MIGRATION);
    seedOldDatabase();

    migrateFully(database);

    expect(allRows(database, "search_setting")).toEqual([
      { id: 1, is_hiding_agencies: 1, is_hiding_contracts: 0 },
    ]);
  });

  test("keeps every model_call row and id, the index and the next id", () => {
    migrateBefore(database, CONTRACT_CHECK_MIGRATION);
    seedOldDatabase();
    const before = callsOf(database);

    migrateFully(database);

    expect(callsOf(database)).toEqual(withNoCacheCounts(before));
    expect(before).toHaveLength(OLD_FEATURES.length);
    insertCall(database, "contract_check");
    expect(callsOf(database).at(-1)).toMatchObject({
      id: OLD_FEATURES.length + 1,
    });
    expect(
      database
        .prepare("PRAGMA index_list(model_call)")
        .all()
        .map((row) => row.name),
    ).toEqual(["model_call_created_at"]);
  });

  test("takes contract_check and every older feature, and refuses an unknown one", () => {
    migrateFully(database);
    addCalledPosting(database);

    for (const feature of [...OLD_FEATURES, "contract_check"]) {
      expect(() => insertCall(database, feature)).not.toThrow();
    }
    expect(() => insertCall(database, "salary_check")).toThrow(/CHECK/);
  });

  test("makes contract_check with a 0 or 1 mark and a 0 or 1 switch", () => {
    migrateFully(database);
    addCalledPosting(database);

    expect(
      database
        .prepare("PRAGMA table_info(contract_check)")
        .all()
        .map((row) => row.name),
    ).toEqual(["posting_id", "is_contract", "created_at"]);
    expect(() =>
      database.exec(
        `INSERT INTO contract_check (posting_id, is_contract, created_at)
         VALUES (1, 2, '${AT}')`,
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      database.exec(
        `INSERT INTO search_setting (id, is_hiding_agencies, is_hiding_contracts)
         VALUES (1, 0, 2)`,
      ),
    ).toThrow(/CHECK/);
  });
});
