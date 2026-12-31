import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertWaitingListing, saveListingRead } from "../listing-queries.ts";
import { insertPosting, type NewPosting } from "../posting-queries.ts";
import {
  findLatestPostingByCanonicalKey,
  isJobPostedAgain,
} from "../reposted-job-queries.ts";
import { insertDismissedJob, insertSavedJob } from "../saved-job-queries.ts";

const KEY = "harbor and finch|product engineer";
const SEEN_AT = "2026-12-01T15:00:00.000Z";
const RECEIVED_AT = "2026-12-04T15:00:00.000Z";
const OLD_LINK = "https://jobs.example.com/old";
const NEW_LINK = "https://jobs.example.com/new";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addPosting(overrides: Partial<NewPosting> = {}): number {
  const { id } = insertPosting(database, {
    canonicalKey: KEY,
    title: "Product Engineer",
    company: "Harbor and Finch",
    location: undefined,
    url: OLD_LINK,
    firstSeenAt: SEEN_AT,
    lastSeenAt: SEEN_AT,
    ...overrides,
  });
  return id;
}

function entry(url = NEW_LINK) {
  return { canonicalKey: KEY, url, receivedAt: RECEIVED_AT };
}

describe("findLatestPostingByCanonicalKey", () => {
  test("returns the posting with the highest id, even when an earlier one was seen later", () => {
    addPosting({ firstSeenAt: "2026-12-03T00:00:00.000Z" });
    const latest = addPosting({ firstSeenAt: SEEN_AT });
    addPosting({ canonicalKey: "other|key" });

    expect(findLatestPostingByCanonicalKey(database, KEY)).toMatchObject({
      id: latest,
      canonical_key: KEY,
    });
  });

  test("returns undefined for a key no posting has", () => {
    addPosting();

    expect(
      findLatestPostingByCanonicalKey(database, "another|key"),
    ).toBeUndefined();
  });
});

describe("isJobPostedAgain", () => {
  test("is true for a new link when the only posting is undecided and past its 48 hours", () => {
    addPosting();

    expect(isJobPostedAgain(database, entry())).toBe(true);
  });

  test("is false for the posting's own link, and for an entry with no link", () => {
    addPosting();

    expect(isJobPostedAgain(database, entry(OLD_LINK))).toBe(false);
    expect(isJobPostedAgain(database, { ...entry(), url: undefined })).toBe(
      false,
    );
  });

  test("is false for a link that only a sighting of one posting with the key has", () => {
    const first = addPosting();
    addPosting({ url: undefined });
    database
      .prepare(
        "INSERT INTO sighting (posting_id, source, source_url, seen_at) VALUES (?, 'linkedin_alert', ?, ?)",
      )
      .run(first, NEW_LINK, SEEN_AT);

    expect(isJobPostedAgain(database, entry())).toBe(false);
  });

  test("is false while the posting is within its 48 hours of the alert", () => {
    addPosting({ firstSeenAt: "2026-12-03T00:00:00.000Z" });

    expect(isJobPostedAgain(database, entry())).toBe(false);
  });

  test("judges a posting by its listing's posted time when the listing has one", () => {
    const id = addPosting();
    insertWaitingListing(database, id, SEEN_AT);
    saveListingRead(
      database,
      id,
      {
        reader: "built_in",
        isOpen: true,
        locationText: undefined,
        salaryMinimumCents: undefined,
        salaryMaximumCents: undefined,
        salaryPeriod: undefined,
        salaryCurrency: undefined,
        description: undefined,
        industry: undefined,
        postedAt: "2026-12-03T12:00:00.000Z",
      },
      SEEN_AT,
    );

    expect(isJobPostedAgain(database, entry())).toBe(false);
  });

  test("is false when a saved posting has the key, whichever id is higher", () => {
    const saved = addPosting();
    insertSavedJob(database, saved, SEEN_AT);
    const dismissed = addPosting();
    insertDismissedJob(database, dismissed, SEEN_AT);

    expect(isJobPostedAgain(database, entry())).toBe(false);
  });

  test("is true when every posting with the key was dismissed from Search", () => {
    insertDismissedJob(database, addPosting(), SEEN_AT);
    insertDismissedJob(database, addPosting(), SEEN_AT);

    expect(isJobPostedAgain(database, entry())).toBe(true);
  });
});
