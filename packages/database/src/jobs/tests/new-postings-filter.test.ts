import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
} from "../listing-queries.ts";
import {
  countFeedPostings,
  insertPosting,
  listFeedPostings,
} from "../posting-queries.ts";
import { addReadListing, VIEWED_AT } from "./saved-job-state.ts";

const AT = "2026-12-11T12:00:00.000Z";
const LIMIT = 100;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function readPosting(key: string): number {
  const { id } = insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: AT,
    lastSeenAt: AT,
  });
  addReadListing(database, id);
  database.prepare("DELETE FROM filter_verdict WHERE posting_id = ?").run(id);
  return id;
}

function verdict(
  postingId: number,
  rule: "closed" | "salary",
  outcome: "pass" | "filtered",
): void {
  insertFilterVerdict(database, {
    postingId,
    profileVersionId: undefined,
    rule,
    outcome,
    reason: "Why.",
    createdAt: AT,
  });
}

function newKeys(): string[] {
  return listFeedPostings(database, "new", VIEWED_AT, {
    limit: LIMIT,
  }).postings.map((row) => row.canonical_key);
}

describe("the New list and its count, with the filter", () => {
  test("leave out a posting whose listing is read and that has no verdict yet", () => {
    readPosting("unchecked");

    expect(newKeys()).toEqual([]);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }).total,
    ).toBe(0);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(0);
  });

  test("leave out a posting with a filtered verdict, even beside a passing one", () => {
    const closed = readPosting("closed");
    verdict(closed, "closed", "filtered");
    verdict(closed, "salary", "pass");
    const underpaid = readPosting("underpaid");
    verdict(underpaid, "closed", "pass");
    verdict(underpaid, "salary", "filtered");

    expect(newKeys()).toEqual([]);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }).total,
    ).toBe(0);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(0);
  });

  test("keep a posting whose listing is read and whose verdicts all pass", () => {
    const passing = readPosting("passing");
    verdict(passing, "closed", "pass");
    verdict(passing, "salary", "pass");

    expect(newKeys()).toEqual(["passing"]);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }).total,
    ).toBe(1);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(1);
  });

  test("leave out a posting whose listing is missing, which no verdict is ever made for", () => {
    const { id } = insertPosting(database, {
      canonicalKey: "missing",
      title: "Title missing",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: AT,
      lastSeenAt: AT,
    });
    insertWaitingListing(database, id, AT);
    markListingMissing(database, id, "No reader could read the page.");

    expect(newKeys()).toEqual([]);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(0);
  });

  test("leave out a posting whose listing is missing but that has a filtered verdict", () => {
    const { id } = insertPosting(database, {
      canonicalKey: "missing-filtered",
      title: "Title missing-filtered",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: AT,
      lastSeenAt: AT,
    });
    insertWaitingListing(database, id, AT);
    markListingMissing(database, id, "No reader could read the page.");
    verdict(id, "closed", "filtered");

    expect(newKeys()).toEqual([]);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }).total,
    ).toBe(0);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(0);
  });

  test("agree with each other when all four cases are present, and leave the missing one out", () => {
    readPosting("unchecked");
    verdict(readPosting("filtered"), "salary", "filtered");
    verdict(readPosting("passing"), "closed", "pass");
    const { id } = insertPosting(database, {
      canonicalKey: "missing",
      title: "Title missing",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: AT,
      lastSeenAt: AT,
    });
    insertWaitingListing(database, id, AT);
    markListingMissing(database, id, "No reader could read the page.");

    expect(newKeys()).toEqual(["passing"]);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }).total,
    ).toBe(1);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(1);
  });
});
