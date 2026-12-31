import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { runInTransaction, type Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  FILTER_POSTING_TASK_KIND,
  insertWaitingListing,
  type ListingRead,
  markListingGone,
  markListingMissing,
  saveListingRead,
} from "../listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";

const CREATED_AT = "2026-12-10T09:30:00.000Z";
const READ_AT = "2026-12-10T10:00:00.000Z";

const FOUND: ListingRead = {
  reader: "built_in",
  isOpen: true,
  locationText: undefined,
  salaryMinimumCents: undefined,
  salaryMaximumCents: undefined,
  salaryPeriod: undefined,
  salaryCurrency: undefined,
  description: undefined,
  industry: undefined,
  postedAt: undefined,
};

let database: Database;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = insertPosting(database, {
    canonicalKey: "a",
    title: "Title a",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: CREATED_AT,
    lastSeenAt: CREATED_AT,
  }).id;
  insertWaitingListing(database, postingId, CREATED_AT);
});

afterEach(() => {
  database.close();
});

function tasks() {
  return database.prepare("SELECT * FROM task ORDER BY id").all();
}

const FILTER_TASK = {
  kind: FILTER_POSTING_TASK_KIND,
  payload: '{"postingId":1}',
  status: "queued",
  attempts: 0,
  run_after: READ_AT,
  created_at: READ_AT,
};

describe("the filter task", () => {
  test("saveListingRead queues one filter_posting task, due at once", () => {
    saveListingRead(database, postingId, FOUND, READ_AT);

    expect(tasks()).toMatchObject([FILTER_TASK]);
  });

  test("markListingGone queues one filter_posting task, due at once", () => {
    markListingGone(database, postingId, READ_AT);

    expect(tasks()).toMatchObject([FILTER_TASK]);
  });

  test("markListingMissing queues none", () => {
    markListingMissing(database, postingId, "No reader could read the page.");

    expect(tasks()).toEqual([]);
  });

  test("a call outside a transaction keeps the listing and the task together", () => {
    saveListingRead(database, postingId, FOUND, READ_AT);

    expect(database.isTransaction).toBe(false);
    expect(database.prepare("SELECT read_status FROM listing").get()).toEqual({
      read_status: "read",
    });
    expect(tasks()).toHaveLength(1);
  });

  test("a call inside a transaction joins it, so a rollback takes the listing and the task together", () => {
    expect(() =>
      runInTransaction(database, () => {
        saveListingRead(database, postingId, FOUND, READ_AT);
        throw new Error("the caller's work failed");
      }),
    ).toThrow("the caller's work failed");

    expect(database.prepare("SELECT read_status FROM listing").get()).toEqual({
      read_status: "waiting",
    });
    expect(tasks()).toEqual([]);
  });

  test("a gone page's call inside a transaction commits with it", () => {
    runInTransaction(database, () => {
      markListingGone(database, postingId, READ_AT);
    });

    expect(database.prepare("SELECT is_open FROM listing").get()).toEqual({
      is_open: 0,
    });
    expect(tasks()).toMatchObject([FILTER_TASK]);
  });
});
