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

const CACHE_TOKENS_MIGRATION = "0053-add-model-call-cache-tokens.sql";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the model call cache tokens migration", () => {
  test("keeps every model_call row, with null in both new columns", () => {
    migrateBefore(database, CACHE_TOKENS_MIGRATION);
    addCalledPosting(database);
    for (const feature of ["scoring", "deep_read", "location_check"]) {
      insertCall(database, feature);
    }
    const before = callsOf(database);
    expect(before[0]).not.toHaveProperty("cache_write_tokens");

    migrateFully(database);

    expect(callsOf(database)).toEqual(withNoCacheCounts(before));
    expect(before).toHaveLength(3);
  });
});
