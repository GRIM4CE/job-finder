import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { hasContractMark, insertContractMark } from "../contract-queries.ts";
import { addPosting, rowsOf, SAVED_AT } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("the contract mark", () => {
  test("is stored for one posting, and only for it", () => {
    const first = addPosting(database, "harborlight|first").id;
    const second = addPosting(database, "harborlight|second").id;
    expect(hasContractMark(database, first)).toBe(false);

    insertContractMark(database, {
      postingId: first,
      isContract: true,
      now: SAVED_AT,
    });

    expect(hasContractMark(database, first)).toBe(true);
    expect(hasContractMark(database, second)).toBe(false);
    expect(rowsOf(database, "contract_check")).toEqual([
      { posting_id: first, is_contract: 1, created_at: SAVED_AT },
    ]);
  });

  test.each([
    [true, false, 1],
    [false, true, 0],
  ])("of %s is kept over a later %s", (isFirst, isLater, stored) => {
    const postingId = addPosting(database, "harborlight|first").id;

    for (const isContract of [isFirst, isLater]) {
      insertContractMark(database, { postingId, isContract, now: SAVED_AT });
    }

    expect(rowsOf(database, "contract_check")).toEqual([
      { posting_id: postingId, is_contract: stored, created_at: SAVED_AT },
    ]);
  });

  test("refuses a posting that is not there", () => {
    expect(() =>
      insertContractMark(database, {
        postingId: 999,
        isContract: true,
        now: SAVED_AT,
      }),
    ).toThrow(/FOREIGN KEY/);
  });
});
