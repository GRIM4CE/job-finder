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

const KNOCKOUT_CHECK_MIGRATION = "0028-create-knockout-check.sql";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the knockout check migration", () => {
  test("keeps every model_call row and id, the index and the next id", () => {
    migrateBefore(database, KNOCKOUT_CHECK_MIGRATION);
    addCalledPosting(database);
    for (const feature of [
      "agency_check",
      "deep_read",
      "listing_reading",
      "location_check",
      "scoring",
    ]) {
      insertCall(database, feature);
    }
    const before = callsOf(database);

    migrateFully(database);

    expect(before).toHaveLength(5);
    expect(callsOf(database)).toEqual(withNoCacheCounts(before));
    insertCall(database, "knockout_check");
    expect(callsOf(database).at(-1)).toMatchObject({
      id: 6,
      feature: "knockout_check",
    });
    expect(() => insertCall(database, "salary_check")).toThrow(/CHECK/);
    expect(
      database
        .prepare("PRAGMA index_list(model_call)")
        .all()
        .map((row) => row.name),
    ).toEqual(["model_call_created_at"]);
  });
});
