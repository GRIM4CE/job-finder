import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  insertWaitingListing,
  markListingMissing,
} from "../listing-queries.ts";
import { insertSavedJob } from "../saved-job-queries.ts";
import {
  countFeedPostings,
  findPostingById,
  insertPosting,
  listFeedPostings,
  recordPostingSeen,
  type NewPosting,
  type PostingRow,
} from "../posting-queries.ts";
import { addReadListing, VIEWED_AT } from "./saved-job-state.ts";

const FIRST_SEEN_AT = "2026-12-09T21:40:26.000Z";
const LAST_SEEN_AT = "2026-12-09T22:10:00.000Z";
const OVER_LIMIT_COUNT = 101;
const LIMIT = 100;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function newPosting(overrides: Partial<NewPosting> = {}): NewPosting {
  return {
    canonicalKey: "northwind-labs|frontend-engineer",
    title: "Frontend Engineer",
    company: "Northwind Labs",
    location: "Remote",
    url: "https://jobs.example.com/frontend-engineer",
    firstSeenAt: FIRST_SEEN_AT,
    lastSeenAt: LAST_SEEN_AT,
    ...overrides,
  };
}

function insertReadPosting(overrides: Partial<NewPosting> = {}): PostingRow {
  const row = insertPosting(database, newPosting(overrides));
  addReadListing(database, row.id);
  return row;
}

function asNew(row: PostingRow) {
  return {
    ...row,
    link_board: null,
    industry: null,
    is_agency: 0,
    posted_at: null,
    summary: null,
    company_label: null,
    can_do: null,
    want_it: null,
    worth_applying: null,
    score_task_status: null,
    has_profile: 0,
  };
}

describe("insertPosting", () => {
  test("stores every column and returns the row", () => {
    const row = insertPosting(database, newPosting());

    expect(row).toEqual({
      id: 1,
      canonical_key: "northwind-labs|frontend-engineer",
      company_key: "northwind-labs",
      title: "Frontend Engineer",
      company: "Northwind Labs",
      location: "Remote",
      url: "https://jobs.example.com/frontend-engineer",
      first_seen_at: FIRST_SEEN_AT,
      last_seen_at: LAST_SEEN_AT,
      board: null,
    });
    expect(database.prepare("SELECT * FROM posting").all()).toEqual([row]);
  });

  test("stores NULL for a posting with no location and no url", () => {
    const row = insertPosting(
      database,
      newPosting({ location: undefined, url: undefined }),
    );

    expect(row.location).toBeNull();
    expect(row.url).toBeNull();
    expect(database.prepare("SELECT location, url FROM posting").get()).toEqual(
      { location: null, url: null },
    );
  });

  test("stores a second posting with the same canonical key", () => {
    const first = insertPosting(database, newPosting());

    const second = insertPosting(database, newPosting({ title: "Other" }));

    expect(second.id).toBe(first.id + 1);
    expect(second.canonical_key).toBe(first.canonical_key);
  });
});

describe("listFeedPostings", () => {
  test("returns postings by first_seen_at newest first, and the higher id first for equal times", () => {
    const oldest = insertReadPosting({
      canonicalKey: "a",
      firstSeenAt: "2026-12-09T08:00:00.000Z",
    });
    const sameTimeFirst = insertReadPosting({
      canonicalKey: "b",
      firstSeenAt: "2026-12-09T10:00:00.000Z",
    });
    const sameTimeSecond = insertReadPosting({
      canonicalKey: "c",
      firstSeenAt: "2026-12-09T10:00:00.000Z",
    });
    const newest = insertReadPosting({
      canonicalKey: "d",
      firstSeenAt: "2026-12-10T10:00:00.000Z",
    });

    const { postings, total } = listFeedPostings(database, "new", VIEWED_AT, {
      limit: LIMIT,
    });

    expect(postings).toEqual(
      [newest, sameTimeSecond, sameTimeFirst, oldest].map(asNew),
    );
    expect(total).toBe(4);
  });

  test("with 101 postings and a limit of 100, returns 100 postings and a total of 101", () => {
    for (let index = 0; index < OVER_LIMIT_COUNT; index += 1) {
      insertReadPosting({ canonicalKey: `key-${String(index)}` });
    }

    const { postings, total } = listFeedPostings(database, "new", VIEWED_AT, {
      limit: LIMIT,
    });

    expect(postings).toHaveLength(LIMIT);
    expect(total).toBe(OVER_LIMIT_COUNT);
  });

  test("skipping 20 of 25 postings returns the 5 after the first 20 in newest-first order, and still totals all 25", () => {
    const skipped = 20;
    const rows = Array.from({ length: 25 }, (_unused, index) =>
      insertReadPosting({ canonicalKey: `key-${String(index)}` }),
    );

    const { postings, total } = listFeedPostings(database, "new", VIEWED_AT, {
      limit: LIMIT,
      offset: skipped,
    });

    expect(postings).toEqual(rows.slice(0, 5).toReversed().map(asNew));
    expect(total).toBe(rows.length);
  });

  test("leaves saved postings out of its list and its total", () => {
    const kept = insertReadPosting({ canonicalKey: "kept" });
    const saved = insertReadPosting({ canonicalKey: "saved" });
    insertSavedJob(database, saved.id, FIRST_SEEN_AT);

    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }),
    ).toEqual({
      postings: [asNew(kept)],
      total: 1,
    });
  });

  test("leaves out a posting with no listing, one whose listing is waiting and one whose listing is missing, and keeps a read one", () => {
    insertPosting(database, newPosting({ canonicalKey: "no-listing" }));
    const waiting = insertPosting(
      database,
      newPosting({ canonicalKey: "waiting" }),
    );
    insertWaitingListing(database, waiting.id, FIRST_SEEN_AT);
    const missing = insertPosting(
      database,
      newPosting({ canonicalKey: "missing" }),
    );
    insertWaitingListing(database, missing.id, FIRST_SEEN_AT);
    markListingMissing(database, missing.id, "No reader could read the page.");
    insertReadPosting({ canonicalKey: "read" });

    const { postings, total } = listFeedPostings(database, "new", VIEWED_AT, {
      limit: LIMIT,
    });

    expect(postings.map((row) => row.canonical_key)).toEqual(["read"]);
    expect(total).toBe(1);
    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(1);
  });

  test("with no postings, returns an empty list and a total of 0", () => {
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }),
    ).toEqual({
      postings: [],
      total: 0,
    });
  });
});

describe("findPostingById", () => {
  test("returns the posting with that id, or undefined", () => {
    const row = insertPosting(database, newPosting());

    expect(findPostingById(database, row.id)).toEqual(row);
    expect(findPostingById(database, row.id + 1)).toBeUndefined();
  });
});

describe("recordPostingSeen", () => {
  test("moves last_seen_at to a later time and leaves first_seen_at and every other column", () => {
    const row = insertPosting(database, newPosting());
    const later = "2026-12-10T08:00:00.000Z";

    recordPostingSeen(database, row.id, later);

    expect(findPostingById(database, row.id)).toEqual({
      ...row,
      last_seen_at: later,
    });
  });

  test("moves first_seen_at to an earlier time and leaves last_seen_at", () => {
    const row = insertPosting(database, newPosting());
    const earlier = "2026-12-09T07:00:00.000Z";

    recordPostingSeen(database, row.id, earlier);

    expect(findPostingById(database, row.id)).toEqual({
      ...row,
      first_seen_at: earlier,
    });
  });

  test("changes nothing for a time between the two", () => {
    const row = insertPosting(database, newPosting());

    recordPostingSeen(database, row.id, "2026-12-09T22:00:00.000Z");

    expect(findPostingById(database, row.id)).toEqual(row);
  });

  test("changes no other posting", () => {
    const row = insertPosting(database, newPosting());
    const other = insertPosting(
      database,
      newPosting({ canonicalKey: "other" }),
    );

    recordPostingSeen(database, row.id, "2026-12-11T00:00:00.000Z");

    expect(findPostingById(database, other.id)).toEqual(other);
  });
});
