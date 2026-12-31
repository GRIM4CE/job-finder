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
} from "./model-call-state.ts";

const JOB_BOARD_MIGRATION = "0054-add-job-boards.sql";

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
  "role_suggestion",
  "scoring",
  "skill_name_grouping",
];

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
  migrateBefore(database, JOB_BOARD_MIGRATION);
  addCalledPosting(database);
  for (const feature of OLD_FEATURES) {
    insertCall(database, feature);
  }
  database.exec(
    "UPDATE model_call SET cache_write_tokens = id, cache_read_tokens = id * 2",
  );
});

afterEach(() => {
  database.close();
});

describe("the job board migration", () => {
  test("keeps every posting, each with no board", () => {
    const before = allRows(database, "posting");

    migrateFully(database);

    expect(allRows(database, "posting")).toEqual(
      before.map((posting) => ({ ...(posting as object), board: null })),
    );
    expect(() =>
      database.exec("UPDATE posting SET board = 'somewhere_else'"),
    ).toThrow(/CHECK/);
  });

  test("keeps every model call, its cache counts too, and takes the new feature", () => {
    const before = callsOf(database);
    expect(before).toHaveLength(OLD_FEATURES.length);
    expect(() => insertCall(database, "board_sorting")).toThrow(/CHECK/);

    migrateFully(database);

    expect(callsOf(database)).toEqual(before);
    insertCall(database, "board_sorting");
    expect(callsOf(database)).toHaveLength(OLD_FEATURES.length + 1);
    expect(() => insertCall(database, "something_else")).toThrow(/CHECK/);
    expect(
      database
        .prepare("SELECT 1 FROM sqlite_master WHERE name = ?")
        .get("model_call_created_at"),
    ).toBeDefined();
  });
});
