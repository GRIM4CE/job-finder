import { minutesBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { OVER_BUDGET_SKIP_MESSAGE } from "../listing-errors.ts";
import {
  countListingFetch,
  insertWaitingListing,
  markListingMissing,
  queueListingRead,
  recordListingError,
  retryListingRead,
} from "../listing-queries.ts";
import { insertPosting, listFeedPostings } from "../posting-queries.ts";
import { countJobsByView, insertSavedJob } from "../saved-job-queries.ts";
import {
  countUnverifiedPostings,
  listUnverifiedPostings,
} from "../unverified-posting-queries.ts";
import { addPosting, VIEWED_AT } from "./saved-job-state.ts";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const LIMIT = 100;
const FORTY_EIGHT_HOURS_IN_MINUTES = 48 * 60;
const NEXT_TRY = new Date("2026-12-12T15:00:00.000Z");

let database: Database;
let seenHour = 0;

beforeEach(() => {
  database = openTestDatabase();
  seenHour = 0;
});

afterEach(() => {
  database.close();
});

function addUnread(key: string): number {
  seenHour += 1;
  const seenAt = `2026-12-11T${String(seenHour).padStart(2, "0")}:00:00.000Z`;
  const { id } = insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: "Northwind Labs",
    location: undefined,
    url: `https://www.linkedin.com/jobs/view/${key}`,
    firstSeenAt: seenAt,
    lastSeenAt: seenAt,
  });
  insertWaitingListing(database, id, seenAt);
  return id;
}

function addMissing(key: string, errorText = "The site answered 429."): number {
  const id = addUnread(key);
  markListingMissing(database, id, errorText);
  return id;
}

function addWaitingAfterFailure(key: string): number {
  const id = addUnread(key);
  countListingFetch(database, id);
  recordListingError(database, id, "The site answered 429.");
  return id;
}

function unverifiedKeys(): string[] {
  return listUnverifiedPostings(database, NOW, LIMIT).map(
    (row) => row.canonical_key,
  );
}

describe("listUnverifiedPostings and countUnverifiedPostings", () => {
  test("return a missing posting and a waiting one with an error, newest first seen first", () => {
    addMissing("older");
    addWaitingAfterFailure("newer");

    expect(unverifiedKeys()).toEqual(["newer", "older"]);
    expect(countUnverifiedPostings(database, NOW)).toBe(2);
    expect(countJobsByView(database, NOW).unverified).toBe(2);
  });

  test("leave out a posting with no listing, one never tried, one read, one filtered, one saved and one dismissed", () => {
    insertPosting(database, {
      canonicalKey: "no-listing",
      title: "Title no-listing",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: NOW.toISOString(),
      lastSeenAt: NOW.toISOString(),
    });
    addUnread("never-tried");
    addPosting(database, "read");
    const filtered = addPosting(database, "filtered");
    insertFilterVerdict(database, {
      postingId: filtered.id,
      profileVersionId: undefined,
      rule: "closed",
      outcome: "filtered",
      reason: "Closed.",
      createdAt: NOW.toISOString(),
    });
    insertSavedJob(database, addMissing("saved"), NOW.toISOString());
    const dismissed = addMissing("dismissed");
    database
      .prepare(
        `INSERT INTO saved_job (posting_id, status, origin, saved_at, updated_at)
         VALUES (?, 'dismissed', 'app', ?, ?)`,
      )
      .run(dismissed, NOW.toISOString(), NOW.toISOString());
    addMissing("kept");

    expect(unverifiedKeys()).toEqual(["kept"]);
    expect(countUnverifiedPostings(database, NOW)).toBe(1);
  });

  test("agree with New: no posting is in both, and a missing one is only here", () => {
    addMissing("missing");
    addWaitingAfterFailure("waiting");
    addPosting(database, "read");

    const newKeys = listFeedPostings(database, "new", VIEWED_AT, {
      limit: LIMIT,
    }).postings.map((row) => row.canonical_key);

    expect(newKeys).toEqual(["read"]);
    expect(unverifiedKeys().toSorted()).toEqual(["missing", "waiting"]);
    expect(countJobsByView(database, VIEWED_AT)).toMatchObject({
      new: 1,
      unverified: 2,
    });
  });

  test("leave out a posting first seen 48 hours ago or more, in the list and the count, and keep one just under", () => {
    for (const [key, minutesOld] of [
      ["just-under", FORTY_EIGHT_HOURS_IN_MINUTES - 1],
      ["exactly-48", FORTY_EIGHT_HOURS_IN_MINUTES],
    ] as const) {
      const seenAt = minutesBefore(NOW, minutesOld).toISOString();
      const { id } = insertPosting(database, {
        canonicalKey: key,
        title: `Title ${key}`,
        company: "Northwind Labs",
        location: undefined,
        url: undefined,
        firstSeenAt: seenAt,
        lastSeenAt: seenAt,
      });
      insertWaitingListing(database, id, seenAt);
      markListingMissing(database, id, "The site answered 429.");
    }

    expect(unverifiedKeys()).toEqual(["just-under"]);
    expect(countUnverifiedPostings(database, NOW)).toBe(1);
    expect(countJobsByView(database, NOW).unverified).toBe(1);
  });

  test("put an unread posting in neither New nor Low scores", () => {
    addMissing("missing");
    addWaitingAfterFailure("waiting");

    for (const feed of ["new", "low"] as const) {
      expect(
        listFeedPostings(database, feed, NOW, { limit: LIMIT }).postings,
      ).toEqual([]);
      expect(countJobsByView(database, NOW)[feed]).toBe(0);
    }
    expect(countJobsByView(database, NOW).unverified).toBe(2);
  });

  test("page by limit and offset", () => {
    for (const key of ["a", "b", "c"]) {
      addMissing(key);
    }

    expect(
      listUnverifiedPostings(database, NOW, 2, 1).map(
        (row) => row.canonical_key,
      ),
    ).toEqual(["b", "a"]);
  });

  test("say what each row's listing and read task are", () => {
    const missing = addMissing("missing");
    const waiting = addWaitingAfterFailure("waiting");
    queueListingRead(database, waiting, NEXT_TRY, NOW);

    expect(listUnverifiedPostings(database, NOW, LIMIT)).toMatchObject([
      {
        id: waiting,
        read_status: "waiting",
        last_error: "The site answered 429.",
        read_task_status: "queued",
        read_task_run_after: NEXT_TRY.toISOString(),
      },
      {
        id: missing,
        read_status: "missing",
        read_task_status: null,
        read_task_run_after: null,
      },
    ]);
  });

  test("keep a posting skipped for the budget in the view after Retry, while it waits", () => {
    expect(OVER_BUDGET_SKIP_MESSAGE).toBe("Skipped: over the model budget.");
    const id = addMissing("skipped", OVER_BUDGET_SKIP_MESSAGE);

    expect(retryListingRead(database, id, NOW)).toBe(true);

    expect(listUnverifiedPostings(database, NOW, LIMIT)).toMatchObject([
      {
        id,
        read_status: "waiting",
        last_error: OVER_BUDGET_SKIP_MESSAGE,
        read_task_status: "queued",
        read_task_run_after: NOW.toISOString(),
      },
    ]);
  });
});
