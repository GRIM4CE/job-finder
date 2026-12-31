import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findKnockoutCheck,
  insertKnockoutCheck,
  type NewKnockoutCheck,
} from "../knockout-check-queries.ts";
import { addPosting, SAVED_AT } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function checkOf(
  postingId: number,
  overrides: Partial<NewKnockoutCheck> = {},
): NewKnockoutCheck {
  return {
    postingId,
    textHash: "a-hash",
    kinds: ["other", "years"],
    settled: [1],
    createdAt: SAVED_AT,
    ...overrides,
  };
}

describe("the knockout check queries", () => {
  test("store a check and find it by posting and text", () => {
    const { id } = addPosting(database, "read");

    insertKnockoutCheck(database, checkOf(id));

    expect(findKnockoutCheck(database, id, "a-hash")).toEqual({
      id: 1,
      posting_id: id,
      kind: "arrival",
      text_hash: "a-hash",
      kinds: '["other","years"]',
      settled: "[1]",
      created_at: SAVED_AT,
    });
    expect(findKnockoutCheck(database, id, "another-hash")).toBeUndefined();
    expect(findKnockoutCheck(database, id + 1, "a-hash")).toBeUndefined();
  });

  test("add nothing for a second check of the same text, and one for another text", () => {
    const { id } = addPosting(database, "read");
    insertKnockoutCheck(database, checkOf(id));

    insertKnockoutCheck(database, checkOf(id, { kinds: [], settled: [] }));
    insertKnockoutCheck(database, checkOf(id, { textHash: "another-hash" }));

    expect(findKnockoutCheck(database, id, "a-hash")?.settled).toBe("[1]");
    expect(
      database.prepare("SELECT text_hash FROM knockout_check").all(),
    ).toHaveLength(2);
  });
});
