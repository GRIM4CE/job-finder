import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addProfile,
  agencyCalls,
  agencyModelCalls,
  AGENCY_DESCRIPTION,
  EMPLOYER_DESCRIPTION,
  handlerWith,
  marks,
  readPosting,
  readTaskCount,
  typesafe,
  verdictOutcomes,
} from "./agency-state.ts";
import { NOW } from "./listing-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

describe("the filter_posting task, marking an agency", () => {
  test("marks a posting Jev is sure about, with its verdicts, a queued read and a model_call row", async () => {
    addProfile(database);
    const postingId = readPosting(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
    expect(verdictOutcomes(database)).toEqual(["pass", "pass", "pass"]);
    expect(readTaskCount(database)).toBe(1);
    expect(agencyModelCalls(database)).toMatchObject([
      {
        feature: "agency_check",
        provider: "typesafe",
        model: "jev-1.16.0",
        cost_microdollars: 42,
        posting_id: postingId,
      },
    ]);
  });

  test("stores 0 for a posting Jev answers low about", async () => {
    addProfile(database);
    const postingId = readPosting(database, {
      description: EMPLOYER_DESCRIPTION,
    });

    await handlerWith(typesafe())(database, NOW, { postingId });

    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 0 }]);
  });

  test("sends the company, title, industry and description as state", async () => {
    addProfile(database);
    const postingId = readPosting(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    const [[request]] = agencyCalls(jev);
    expect(request).toMatchObject({
      model: "jev-1.16.0",
      state: {
        company: "Harbor & Finch",
        title: "Product Engineer",
        industry: "Software",
        description: AGENCY_DESCRIPTION,
      },
    });
    expect(Object.keys(request.questions)).toEqual(["other_employer"]);
  });

  test.each([
    [0.9, 1],
    [0.89, 0],
  ])(
    "stores the mark for an answer of %s as %s",
    async (probability, isAgency) => {
      addProfile(database, false);
      const postingId = readPosting(database);

      await handlerWith(typesafe(undefined, probability))(database, NOW, {
        postingId,
      });

      expect(marks(database)).toEqual([
        { posting_id: postingId, is_agency: isAgency },
      ]);
    },
  );

  test.each(["Staffing and Recruiting", " staffing / recruiting "])(
    "marks the industry %j with no call and no client",
    async (industry) => {
      addProfile(database, false);
      const postingId = readPosting(database, {
        industry,
        description: undefined,
      });
      const jev = typesafe();

      await handlerWith(jev)(database, NOW, { postingId });

      expect(marks(database)).toEqual([
        { posting_id: postingId, is_agency: 1 },
      ]);
      expect(jev.createTypeSafeClient).not.toHaveBeenCalled();
      expect(agencyModelCalls(database)).toEqual([]);
    },
  );

  test("asks about an industry that does not settle it", async () => {
    addProfile(database, false);
    const postingId = readPosting(database, {
      industry: "Healthcare staffing",
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(agencyCalls(jev)).toHaveLength(1);
    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
  });

  test("makes its own client, also after the location check made one", async () => {
    addProfile(database);
    const postingId = readPosting(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.createTypeSafeClient).toHaveBeenCalledTimes(3);
  });

  test("still checks a posting with no home country in the profile, so with no location call", async () => {
    addProfile(database, false);
    const postingId = readPosting(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.asks).toHaveBeenCalledTimes(2);
    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
  });
});

describe("the filter_posting task, when a rule filters the posting out", () => {
  test("makes no agency call and stores no mark for a closed listing", async () => {
    addProfile(database);
    const postingId = readPosting(database, { isOpen: false });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.createTypeSafeClient).not.toHaveBeenCalled();
    expect(marks(database)).toEqual([]);
  });

  test("makes no agency call and stores no mark for a posting the salary rule filters in the same run", async () => {
    insertProfileVersion(database, {
      body: "Ten years building web products.",
      minimumSalaryCents: 16_000_000,
      createdAt: NOW.toISOString(),
    });
    const postingId = readPosting(database, {
      salaryMinimumCents: 12_000_000,
      salaryMaximumCents: 15_000_000,
      salaryPeriod: "year",
      salaryCurrency: "USD",
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(
      database
        .prepare("SELECT outcome FROM filter_verdict WHERE rule = 'salary'")
        .all(),
    ).toEqual([{ outcome: "filtered" }]);
    expect(agencyCalls(jev)).toEqual([]);
    expect(jev.createTypeSafeClient).not.toHaveBeenCalled();
    expect(marks(database)).toEqual([]);
  });

  test("makes no agency call for a location the location check filters", async () => {
    addProfile(database);
    const postingId = readPosting(database, { locationText: "Germany only" });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(agencyCalls(jev)).toEqual([]);
    expect(marks(database)).toEqual([]);
  });

  test("makes no agency call for a posting with a filtered verdict stored under another profile version", async () => {
    const olderVersion = addProfile(database);
    const postingId = readPosting(database);
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: olderVersion,
      rule: "salary",
      outcome: "filtered",
      reason: "Stored earlier.",
      createdAt: NOW.toISOString(),
    });
    addProfile(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(agencyCalls(jev)).toEqual([]);
    expect(marks(database)).toEqual([]);
  });
});
