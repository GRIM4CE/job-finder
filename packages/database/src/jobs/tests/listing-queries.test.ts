import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  countListingFetch,
  findListing,
  insertWaitingListing,
  type ListingRead,
  markListingGone,
  markListingMissing,
  queueListingRead,
  READ_LISTING_TASK_KIND,
  recordListingError,
  retryListingRead,
  saveListingRead,
} from "../listing-queries.ts";
import { addPosting } from "./saved-job-state.ts";

const CREATED_AT = "2026-12-10T09:30:00.000Z";
const READ_AT = "2026-12-10T10:00:00.000Z";
const LONG_ERROR_LENGTH = 800;
const ERROR_LIMIT = 500;

const FOUND: ListingRead = {
  reader: "built_in",
  isOpen: true,
  locationText: "Remote; USA",
  salaryMinimumCents: 12_000_000,
  salaryMaximumCents: 15_000_000,
  salaryPeriod: "year",
  salaryCurrency: "USD",
  description: "About the role",
  industry: "Software",
  postedAt: "2026-12-10T06:00:00.000Z",
};

let database: Database;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = addPosting(database, "a").id;
  // addPosting gives the posting a read listing, and its filter task; these
  // tests start without either.
  database.exec("DELETE FROM listing");
  database.exec("DELETE FROM task");
});

afterEach(() => {
  database.close();
});

function listing() {
  const row = findListing(database, postingId);
  if (row === undefined) {
    throw new Error("The posting has no listing.");
  }
  return row;
}

describe("insertWaitingListing", () => {
  test("inserts a waiting listing with no fetch tried and every detail null, and returns it", () => {
    const row = insertWaitingListing(database, postingId, CREATED_AT);

    expect(row).toEqual({
      id: 1,
      posting_id: postingId,
      read_status: "waiting",
      reader: null,
      attempts: 0,
      is_open: null,
      location_text: null,
      salary_minimum_cents: null,
      salary_maximum_cents: null,
      salary_period: null,
      salary_currency: null,
      description: null,
      industry: null,
      posted_at: null,
      last_error: null,
      read_at: null,
      created_at: CREATED_AT,
      company_board_url: null,
    });
  });

  test("throws for a posting that has a listing, and for one that does not exist", () => {
    insertWaitingListing(database, postingId, CREATED_AT);

    expect(() => insertWaitingListing(database, postingId, CREATED_AT)).toThrow(
      /UNIQUE/,
    );
    expect(() => insertWaitingListing(database, 999, CREATED_AT)).toThrow(
      /FOREIGN KEY/,
    );
  });
});

describe("findListing", () => {
  test("returns undefined for a posting with no listing", () => {
    expect(findListing(database, postingId)).toBeUndefined();
  });
});

describe("saveListingRead", () => {
  test("stores what the reader found, sets the listing read and clears the last error", () => {
    insertWaitingListing(database, postingId, CREATED_AT);
    recordListingError(database, postingId, "The site answered 503.");

    saveListingRead(database, postingId, FOUND, READ_AT);

    expect(listing()).toMatchObject({
      read_status: "read",
      reader: "built_in",
      is_open: 1,
      location_text: "Remote; USA",
      salary_minimum_cents: 12_000_000,
      salary_maximum_cents: 15_000_000,
      salary_period: "year",
      salary_currency: "USD",
      description: "About the role",
      industry: "Software",
      posted_at: "2026-12-10T06:00:00.000Z",
      last_error: null,
      read_at: READ_AT,
    });
  });

  test("stores a closed listing as 0 and what the page did not say as null", () => {
    insertWaitingListing(database, postingId, CREATED_AT);

    saveListingRead(
      database,
      postingId,
      {
        reader: "built_in",
        isOpen: false,
        locationText: undefined,
        salaryMinimumCents: undefined,
        salaryMaximumCents: undefined,
        salaryPeriod: undefined,
        salaryCurrency: undefined,
        description: undefined,
        industry: undefined,
        postedAt: undefined,
      },
      READ_AT,
    );

    expect(listing()).toMatchObject({
      is_open: 0,
      location_text: null,
      salary_period: null,
    });
    saveListingRead(
      database,
      postingId,
      { ...FOUND, isOpen: undefined },
      READ_AT,
    );
    expect(listing().is_open).toBeNull();
  });
});

describe("markListingGone", () => {
  test("sets the listing read and closed, with no reader", () => {
    insertWaitingListing(database, postingId, CREATED_AT);

    markListingGone(database, postingId, READ_AT);

    expect(listing()).toMatchObject({
      read_status: "read",
      reader: null,
      is_open: 0,
      read_at: READ_AT,
    });
  });
});

describe("markListingMissing and recordListingError", () => {
  test("make the listing missing, or only note the error, and cut it to 500 characters", () => {
    insertWaitingListing(database, postingId, CREATED_AT);

    recordListingError(database, postingId, "x".repeat(LONG_ERROR_LENGTH));
    expect(listing()).toMatchObject({ read_status: "waiting" });
    expect(listing().last_error).toHaveLength(ERROR_LIMIT);

    markListingMissing(database, postingId, "No reader could read the page.");
    expect(listing()).toMatchObject({
      read_status: "missing",
      last_error: "No reader could read the page.",
      read_at: null,
    });
  });
});

describe("countListingFetch", () => {
  test("counts each fetch and returns how many there have been", () => {
    insertWaitingListing(database, postingId, CREATED_AT);

    expect(countListingFetch(database, postingId)).toBe(1);
    expect(countListingFetch(database, postingId)).toBe(2);
    expect(listing().attempts).toBe(2);
  });
});

describe("retryListingRead", () => {
  const NOW = new Date("2026-12-10T12:00:00.000Z");
  const LATER = new Date("2026-12-10T15:00:00.000Z");
  const IGNORING_BUDGET = JSON.stringify({ postingId: 1, ignoreBudget: true });

  function openReads() {
    return database
      .prepare("SELECT payload, status, run_after FROM task ORDER BY id")
      .all();
  }

  test("queues one read due now for a missing listing and starts its tries again, keeping the error", () => {
    insertWaitingListing(database, postingId, CREATED_AT);
    countListingFetch(database, postingId);
    markListingMissing(database, postingId, "An error");

    expect(retryListingRead(database, postingId, NOW)).toBe(true);

    expect(listing()).toMatchObject({
      read_status: "waiting",
      attempts: 0,
      last_error: "An error",
    });
    expect(openReads()).toEqual([
      {
        payload: JSON.stringify({ postingId, ignoreBudget: true }),
        status: "queued",
        run_after: NOW.toISOString(),
      },
    ]);
  });

  test("brings a read queued for later forward and adds none", () => {
    insertWaitingListing(database, postingId, CREATED_AT);
    countListingFetch(database, postingId);
    recordListingError(database, postingId, "An error");
    queueListingRead(database, postingId, LATER, NOW);

    expect(retryListingRead(database, postingId, NOW)).toBe(true);

    expect(listing()).toMatchObject({
      read_status: "waiting",
      attempts: 0,
      last_error: "An error",
    });
    expect(openReads()).toEqual([
      {
        payload: IGNORING_BUDGET,
        status: "queued",
        run_after: NOW.toISOString(),
      },
    ]);
  });

  test("changes nothing while a read is due or running", () => {
    insertWaitingListing(database, postingId, CREATED_AT);
    countListingFetch(database, postingId);
    recordListingError(database, postingId, "An error");
    queueListingRead(database, postingId, NOW, NOW);
    const before = listing();

    expect(retryListingRead(database, postingId, NOW)).toBe(false);
    database.exec("UPDATE task SET status = 'running'");
    expect(retryListingRead(database, postingId, NOW)).toBe(false);

    expect(listing()).toEqual(before);
    expect(openReads()).toEqual([
      {
        payload: JSON.stringify({ postingId }),
        status: "running",
        run_after: NOW.toISOString(),
      },
    ]);
  });

  test("changes nothing for a listing that is read or was never tried", () => {
    insertWaitingListing(database, postingId, CREATED_AT);
    expect(retryListingRead(database, postingId, NOW)).toBe(false);
    expect(listing()).toMatchObject({ read_status: "waiting", attempts: 0 });

    saveListingRead(database, postingId, FOUND, READ_AT);
    database.exec("DELETE FROM task");
    expect(retryListingRead(database, postingId, NOW)).toBe(false);

    expect(listing()).toMatchObject({ read_status: "read" });
    expect(openReads()).toEqual([]);
  });
});

describe("queueListingRead", () => {
  test("queues a read_listing task for the posting, due when asked", () => {
    const due = new Date("2026-12-10T13:00:00.000Z");
    const now = new Date(CREATED_AT);

    queueListingRead(database, postingId, due, now);

    expect(database.prepare("SELECT * FROM task").all()).toMatchObject([
      {
        kind: READ_LISTING_TASK_KIND,
        payload: JSON.stringify({ postingId }),
        status: "queued",
        run_after: due.toISOString(),
        created_at: CREATED_AT,
      },
    ]);
  });

  test("with the budget ignored, adds ignoreBudget true to the payload", () => {
    const now = new Date(CREATED_AT);

    queueListingRead(database, postingId, now, now, true);

    expect(database.prepare("SELECT payload FROM task").all()).toEqual([
      { payload: JSON.stringify({ postingId, ignoreBudget: true }) },
    ]);
  });
});
