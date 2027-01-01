import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  insertListingTry,
  type ListingTryOutcome,
  type NewListingTry,
} from "../listing-try-queries.ts";
import { addPosting } from "./saved-job-state.ts";

const TRIED_AT = "2026-12-10T09:30:00.123Z";
const RETRY_AFTER = "2026-12-10T10:30:00.000Z";

let database: Database;
let refusal: NewListingTry;

beforeEach(() => {
  database = openTestDatabase();
  refusal = {
    postingId: addPosting(database, "northwind labs|editor").id,
    site: "linkedin",
    tryNumber: 1,
    outcome: "refused",
    status: 429,
    answerBytes: 1530,
    retryAfter: RETRY_AFTER,
    triedAt: TRIED_AT,
  };
});

afterEach(() => {
  database.close();
});

describe("insertListingTry", () => {
  test("stores each column and returns the row", () => {
    const row = insertListingTry(database, refusal);

    expect({ ...row }).toEqual({
      id: 1,
      posting_id: refusal.postingId,
      site: "linkedin",
      try_number: 1,
      outcome: "refused",
      status: 429,
      answer_bytes: 1530,
      retry_after: RETRY_AFTER,
      tried_at: TRIED_AT,
    });
  });

  test("stores nulls for what is left out", () => {
    const { postingId } = refusal;

    const row = insertListingTry(database, {
      postingId,
      site: "built_in",
      tryNumber: 2,
      outcome: "read",
      triedAt: TRIED_AT,
    });

    expect(row).toMatchObject({
      status: null,
      answer_bytes: null,
      retry_after: null,
    });
  });

  test("is refused by the database for an outcome outside the four", () => {
    expect(() =>
      insertListingTry(database, {
        ...refusal,
        outcome: "skipped" as ListingTryOutcome,
      }),
    ).toThrow(/CHECK constraint failed/);
  });

  test("stores a second row for the same posting and try number", () => {
    insertListingTry(database, refusal);
    insertListingTry(database, refusal);

    expect(database.prepare("SELECT id FROM listing_try").all()).toHaveLength(
      2,
    );
  });
});
