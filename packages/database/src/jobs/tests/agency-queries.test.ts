import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  hasAgencyMark,
  insertAgencyMark,
  IS_AGENCY_SQL,
  setCompanyAgency,
} from "../agency-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
} from "../listing-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import {
  countFeedPostings,
  insertPosting,
  listFeedPostings,
} from "../posting-queries.ts";
import { countJobsByView, listSavedJobs } from "../saved-job-queries.ts";
import {
  countUnverifiedPostings,
  listUnverifiedPostings,
} from "../unverified-posting-queries.ts";
import {
  addPosting,
  rowsOf,
  SAVED_AT,
  saveNew,
  VIEWED_AT,
} from "./saved-job-state.ts";

const CHOSEN_AT = "2026-12-10T10:00:00.000Z";
const CHANGED_AT = "2026-12-10T11:00:00.000Z";
const UNKNOWN_ID = 999;
const LIMIT = 100;
const PAGE = { limit: LIMIT };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function choose(postingId: number, isAgency: boolean, now = CHOSEN_AT) {
  return setCompanyAgency(database, { postingId, isAgency, now });
}

describe("setCompanyAgency", () => {
  test("stores a choice under the company's key", () => {
    const { id } = addPosting(database, "lumen staffing|design engineer");

    expect(choose(id, true)).toBe(true);

    expect(rowsOf(database, "company_agency")).toEqual([
      { company_key: "lumen staffing", is_agency: 1, updated_at: CHOSEN_AT },
    ]);
  });

  test("replaces an earlier choice and stores a No as a row", () => {
    const { id } = addPosting(database, "lumen staffing|design engineer");
    choose(id, true);

    expect(choose(id, false, CHANGED_AT)).toBe(true);

    expect(rowsOf(database, "company_agency")).toEqual([
      { company_key: "lumen staffing", is_agency: 0, updated_at: CHANGED_AT },
    ]);
  });

  test("covers a posting of the company added afterward, and no other company", () => {
    const { id } = addPosting(database, "lumen staffing|design engineer");
    choose(id, true);

    addPosting(database, "lumen staffing|data engineer");
    addPosting(database, "copperline maps|data engineer");

    const marks = listFeedPostings(database, "new", VIEWED_AT, PAGE)
      .postings.map((row) => [row.canonical_key, row.is_agency])
      .toSorted();
    expect(marks).toEqual([
      ["copperline maps|data engineer", 0],
      ["lumen staffing|data engineer", 1],
      ["lumen staffing|design engineer", 1],
    ]);
  });

  test("returns false and writes nothing for a posting that does not exist", () => {
    addPosting(database, "lumen staffing|design engineer");

    expect(choose(UNKNOWN_ID, true)).toBe(false);

    expect(rowsOf(database, "company_agency")).toEqual([]);
  });
});

function addUnverified(key: string): number {
  const { id } = insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: "Lumen Staffing",
    location: undefined,
    url: undefined,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  });
  insertWaitingListing(database, id, SAVED_AT);
  markListingMissing(database, id, "The site answered 429.");
  return id;
}

type Reading = {
  readonly marks: readonly (readonly [string, 0 | 1])[];
  readonly details: 0 | 1 | undefined;
  readonly counts: unknown;
  readonly order: readonly (readonly string[])[];
};

// The one company has a job in every kind of list; another company has one in
// each, to show that a choice covers the first alone.
function seedBothCompanies(): number {
  addPosting(database, "lumen staffing|new role");
  addPosting(database, "copperline maps|new role");
  saveNew(database, "lumen staffing|saved role");
  saveNew(database, "copperline maps|saved role");
  addUnverified("lumen staffing|unread role");
  addUnverified("copperline maps|unread role");
  return addPosting(database, "lumen staffing|page role").id;
}

function read(pageId: number): Reading {
  const feed = listFeedPostings(database, "new", VIEWED_AT, PAGE).postings;
  const saved = listSavedJobs(database, "saved", PAGE);
  const unverified = listUnverifiedPostings(database, VIEWED_AT, LIMIT);
  const key = (row: { readonly canonical_key: string }) => row.canonical_key;
  const savedKey = (row: (typeof saved)[number]) =>
    row.title.replace("Title ", "");
  return {
    marks: [
      ...feed.map((row) => [row.canonical_key, row.is_agency] as const),
      ...saved.map((row) => [savedKey(row), row.is_agency] as const),
      ...unverified.map((row) => [row.canonical_key, row.is_agency] as const),
    ],
    details: findJobDetails(database, pageId)?.is_agency,
    counts: [
      countJobsByView(database, VIEWED_AT),
      countFeedPostings(database, "new", VIEWED_AT),
      countUnverifiedPostings(database, VIEWED_AT),
    ],
    order: [feed.map(key), saved.map(savedKey), unverified.map(key)],
  };
}

describe("is_agency on the four row types", () => {
  test("is 0 with no choice and with a No, and 1 with a Yes, on each", () => {
    const pageId = seedBothCompanies();
    const before = read(pageId);
    expect(before.marks.length).toBe(7);
    expect(before.marks.every(([, isAgency]) => isAgency === 0)).toBe(true);
    expect(before.details).toBe(0);

    choose(pageId, false);
    expect(read(pageId)).toEqual(before);

    choose(pageId, true);
    const after = read(pageId);
    expect(after.details).toBe(1);
    expect(
      after.marks
        .filter(([, isAgency]) => isAgency === 1)
        .map(([key]) => key)
        .toSorted(),
    ).toEqual([
      "lumen staffing|new role",
      "lumen staffing|page role",
      "lumen staffing|saved role",
      "lumen staffing|unread role",
    ]);
  });

  test("leaves every count and the order of every list as they were", () => {
    const pageId = seedBothCompanies();
    const before = read(pageId);

    choose(pageId, true);

    const after = read(pageId);
    expect(after.counts).toEqual(before.counts);
    expect(after.order).toEqual(before.order);
  });
});

describe("the app's mark", () => {
  function isAgencyOf(postingId: number): unknown {
    return (
      database
        .prepare(
          `SELECT ${IS_AGENCY_SQL} AS is_agency FROM posting WHERE id = ?`,
        )
        .get(postingId) as { is_agency: number }
    ).is_agency;
  }

  function mark(postingId: number, isAgency: boolean): void {
    insertAgencyMark(database, { postingId, isAgency, now: CHOSEN_AT });
  }

  test("is 0 with no choice and no mark", () => {
    const { id } = addPosting(database, "lumen staffing|design engineer");

    expect(isAgencyOf(id)).toBe(0);
    expect(hasAgencyMark(database, id)).toBe(false);
  });

  test("is the mark when there is no choice", () => {
    const yes = addPosting(database, "lumen staffing|design engineer").id;
    const no = addPosting(database, "copperline maps|data engineer").id;

    mark(yes, true);
    mark(no, false);

    expect([isAgencyOf(yes), isAgencyOf(no)]).toEqual([1, 0]);
    expect(hasAgencyMark(database, yes)).toBe(true);
  });

  test("loses to the owner's choice in both directions", () => {
    const marked = addPosting(database, "lumen staffing|design engineer").id;
    const unmarked = addPosting(database, "copperline maps|data engineer").id;
    mark(marked, true);
    mark(unmarked, false);

    choose(marked, false);
    choose(unmarked, true);

    expect([isAgencyOf(marked), isAgencyOf(unmarked)]).toEqual([0, 1]);
  });

  test("covers one posting, and the choice covers every posting of the company", () => {
    const first = addPosting(database, "lumen staffing|design engineer").id;
    const second = addPosting(database, "lumen staffing|data engineer").id;

    mark(first, true);

    expect([isAgencyOf(first), isAgencyOf(second)]).toEqual([1, 0]);
    choose(first, false);
    expect([isAgencyOf(first), isAgencyOf(second)]).toEqual([0, 0]);
  });

  test("keeps the first mark stored for a posting", () => {
    const { id } = addPosting(database, "lumen staffing|design engineer");
    mark(id, true);

    mark(id, false);

    expect(rowsOf(database, "agency_check")).toEqual([
      { posting_id: id, is_agency: 1, created_at: CHOSEN_AT },
    ]);
  });
});
