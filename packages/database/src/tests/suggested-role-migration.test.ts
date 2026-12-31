import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import {
  addCalledPosting,
  callsOf,
  insertCall,
  migrateBefore,
  migrateFully,
  withNoCacheCounts,
} from "./model-call-state.ts";

const SUGGESTED_ROLE_MIGRATION = "0052-create-suggested-role.sql";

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
  "contract_check",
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
  for (const feature of OLD_FEATURES) {
    insertCall(database, feature);
  }
}

describe("the suggested role migration", () => {
  test("keeps every model call and takes the new feature", () => {
    migrateBefore(database, SUGGESTED_ROLE_MIGRATION);
    seedOldDatabase();
    const before = callsOf(database);
    expect(before).toHaveLength(OLD_FEATURES.length);
    expect(() => insertCall(database, "role_suggestion")).toThrow(/CHECK/);

    migrateFully(database);

    expect(callsOf(database)).toEqual(withNoCacheCounts(before));
    insertCall(database, "role_suggestion");
    expect(callsOf(database)).toHaveLength(OLD_FEATURES.length + 1);
    expect(() => insertCall(database, "something_else")).toThrow(/CHECK/);
    expect(
      database
        .prepare("SELECT 1 FROM sqlite_master WHERE name = ?")
        .get("model_call_created_at"),
    ).toBeDefined();
  });
});
