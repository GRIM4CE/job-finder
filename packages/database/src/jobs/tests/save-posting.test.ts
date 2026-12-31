import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { savePosting } from "../save-posting.ts";
import { insertDismissedJob } from "../saved-job-queries.ts";
import { addPosting, rowsOf, SAVED_AT } from "./saved-job-state.ts";

const NOW = new Date(SAVED_AT);

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

// The read listing queued a filter task, which is not what a save adds.
function addUnsaved(key: string): number {
  const { id } = addPosting(database, key);
  database.exec("DELETE FROM task");
  return id;
}

describe("savePosting", () => {
  test("adds the job, one queued read_saved_posting task and one to sort it", () => {
    const postingId = addUnsaved("read");

    const saved = savePosting(database, postingId, NOW);

    expect(saved).toMatchObject({
      posting_id: postingId,
      status: "saved",
      saved_at: SAVED_AT,
    });
    expect(rowsOf(database, "saved_job")).toHaveLength(1);
    expect(rowsOf(database, "task")).toMatchObject([
      {
        kind: "read_saved_posting",
        payload: JSON.stringify({ postingId }),
        status: "queued",
        run_after: SAVED_AT,
      },
      {
        kind: "sort_by_profile_filters",
        status: "queued",
        run_after: SAVED_AT,
      },
    ]);
  });

  test("adds neither for a posting already saved", () => {
    const postingId = addUnsaved("read");
    savePosting(database, postingId, NOW);

    expect(savePosting(database, postingId, NOW)).toBeUndefined();

    expect(rowsOf(database, "saved_job")).toHaveLength(1);
    expect(rowsOf(database, "task")).toHaveLength(2);
  });

  test.each([
    [
      "a dismissed posting",
      () => {
        const postingId = addUnsaved("dismissed");
        insertDismissedJob(database, postingId, SAVED_AT);
        return postingId;
      },
    ],
    ["a posting that is not there", () => 404],
  ])("adds neither for %s", (_name, add) => {
    const postingId = add();
    const before = rowsOf(database, "saved_job");

    expect(savePosting(database, postingId, NOW)).toBeUndefined();

    expect(rowsOf(database, "saved_job")).toEqual(before);
    expect(rowsOf(database, "task")).toEqual([]);
  });
});
