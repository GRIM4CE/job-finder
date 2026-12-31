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

const BULLET_GRADE_MIGRATION = "0035-add-bullet-grades.sql";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the bullet grade migration", () => {
  test("keeps every model_call row with its id and takes the new feature", () => {
    migrateBefore(database, BULLET_GRADE_MIGRATION);
    addCalledPosting(database);
    for (const feature of [
      "agency_check",
      "deep_read",
      "deep_read_on_save",
      "knockout_check",
      "listing_reading",
      "location_check",
      "scoring",
      "skill_name_grouping",
    ]) {
      insertCall(database, feature);
    }
    const before = callsOf(database);

    migrateFully(database);

    expect(callsOf(database)).toEqual(withNoCacheCounts(before));
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    insertCall(database, "bullet_grading");
    expect(callsOf(database).at(-1)).toMatchObject({ id: 9 });
    expect(() => insertCall(database, "salary_check")).toThrow(/CHECK/);
  });
});
