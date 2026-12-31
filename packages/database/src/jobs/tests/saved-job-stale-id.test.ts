import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { changeSavedJobStatus } from "../saved-job-queries.ts";
import { addPosting, LATER, rowsOf, saveNew } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("changeSavedJobStatus with a posting id that does not match", () => {
  test("a change with the right id and another posting changes nothing", () => {
    const saved = saveNew(database, "a");
    const other = addPosting(database, "b");

    const changed = changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: other.id,
      status: "reviewing",
      at: LATER,
      recordedAt: LATER,
    });

    expect(changed).toBeUndefined();
    expect(rowsOf(database, "saved_job")).toEqual([saved]);
    expect(rowsOf(database, "status_event")).toHaveLength(1);
  });
});
