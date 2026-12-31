import type { Database } from "@job-finder/database/database-connection";
import {
  type ListingRead,
  markListingGone,
  markListingMissing,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { addWaitingPosting, NOW } from "./listing-state.ts";

const MINIMUM_CENTS = 16_000_000;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function found(overrides: Partial<ListingRead> = {}): ListingRead {
  return {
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
    ...overrides,
  };
}

function readPosting(overrides: Partial<ListingRead> = {}): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(database, postingId, found(overrides), NOW.toISOString());
  return postingId;
}

function addProfile(minimumSalaryCents: number | undefined): number {
  return insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents,
    createdAt: NOW.toISOString(),
  }).id;
}

function verdicts() {
  return database
    .prepare(
      "SELECT posting_id, profile_version_id, rule, outcome, reason FROM filter_verdict ORDER BY id",
    )
    .all();
}

const filterPostingTask = createFilterPosting({
  createTypeSafeClient: createFakeTypeSafeClient,
  dailyCapDollars: 5,
});

function run(postingId: number): Promise<void> {
  return filterPostingTask(database, NOW, { postingId });
}

describe("the filter_posting handler, for a listing that is read", () => {
  test("stores one closed and one salary verdict against the latest profile version", async () => {
    addProfile(MINIMUM_CENTS);
    const latest = addProfile(MINIMUM_CENTS);
    const postingId = readPosting({
      salaryMinimumCents: 12_000_000,
      salaryMaximumCents: 15_000_000,
      salaryPeriod: "year",
      salaryCurrency: "USD",
    });

    await run(postingId);

    expect(verdicts()).toEqual([
      {
        posting_id: postingId,
        profile_version_id: latest,
        rule: "closed",
        outcome: "pass",
        reason: "The listing does not say it is closed.",
      },
      {
        posting_id: postingId,
        profile_version_id: latest,
        rule: "salary",
        outcome: "filtered",
        reason:
          "Pay tops out at $150,000 a year, below the minimum of $160,000.",
      },
    ]);
  });

  test("stores the verdicts against no profile version when there is no profile", async () => {
    const postingId = readPosting();

    await run(postingId);

    expect(verdicts()).toEqual([
      expect.objectContaining({
        rule: "closed",
        outcome: "pass",
        profile_version_id: null,
      }),
      {
        posting_id: postingId,
        profile_version_id: null,
        rule: "salary",
        outcome: "pass",
        reason: "No minimum salary in the profile.",
      },
      {
        posting_id: postingId,
        profile_version_id: null,
        rule: "location",
        outcome: "pass",
        reason: "No home in the resume bank.",
      },
    ]);
  });

  test("filters a listing that is closed", async () => {
    const postingId = readPosting({ isOpen: false });

    await run(postingId);

    expect(verdicts()).toContainEqual(
      expect.objectContaining({ rule: "closed", outcome: "filtered" }),
    );
  });

  test("filters a gone page, which is stored as read and closed", async () => {
    const postingId = addWaitingPosting(database);
    markListingGone(database, postingId, NOW.toISOString());

    await run(postingId);

    expect(verdicts()).toContainEqual(
      expect.objectContaining({
        rule: "closed",
        outcome: "filtered",
        reason: "The listing is closed or its page is gone.",
      }),
    );
  });

  test("treats a listing that does not say whether it is open as open", async () => {
    const postingId = readPosting({ isOpen: undefined });

    await run(postingId);

    expect(verdicts()[0]).toMatchObject({ rule: "closed", outcome: "pass" });
  });

  test("turns hourly pay into a year at 2,080 hours", async () => {
    addProfile(11_000_000);
    const postingId = readPosting({
      salaryMinimumCents: 5000,
      salaryMaximumCents: 5000,
      salaryPeriod: "hour",
      salaryCurrency: "USD",
    });

    await run(postingId);

    expect(verdicts()[1]).toMatchObject({
      rule: "salary",
      outcome: "filtered",
      reason: "Pay tops out at $104,000 a year, below the minimum of $110,000.",
    });
  });

  test("reads a listing with some salary columns missing as showing no pay", async () => {
    addProfile(MINIMUM_CENTS);
    const postingId = readPosting({
      salaryMaximumCents: 100,
      salaryPeriod: "year",
    });

    await run(postingId);

    expect(verdicts()[1]).toMatchObject({
      outcome: "pass",
      reason: "No pay shown.",
    });
  });

  test("run twice, adds no row", async () => {
    addProfile(MINIMUM_CENTS);
    const postingId = readPosting();

    await run(postingId);
    await run(postingId);

    expect(verdicts()).toHaveLength(3);
  });

  test("run again after a newer profile version, checks the posting against it too", async () => {
    addProfile(MINIMUM_CENTS);
    const postingId = readPosting();
    await run(postingId);
    addProfile(MINIMUM_CENTS);

    await run(postingId);

    expect(verdicts()).toHaveLength(6);
  });
});

describe("the filter_posting handler, for any other listing", () => {
  test("does nothing for a waiting listing", async () => {
    const postingId = addWaitingPosting(database);

    await run(postingId);

    expect(verdicts()).toEqual([]);
  });

  test("does nothing for a missing listing", async () => {
    const postingId = addWaitingPosting(database);
    markListingMissing(database, postingId, "No reader could read the page.");

    await run(postingId);

    expect(verdicts()).toEqual([]);
  });

  test("does nothing for a posting with no listing", async () => {
    await run(404);

    expect(verdicts()).toEqual([]);
  });

  test("rejects a payload with no posting id", async () => {
    await expect(filterPostingTask(database, NOW, {})).rejects.toThrow(
      "The filter_posting payload has no postingId.",
    );
  });
});
