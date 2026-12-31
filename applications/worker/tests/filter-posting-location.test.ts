import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import {
  type ListingRead,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import {
  insertProfileVersion,
  type NewProfileVersion,
} from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import type {
  JevRequest,
  TypeSafeCallContext,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { storeBank } from "./bank-state.ts";
import { addWaitingPosting, NOW } from "./listing-state.ts";

const DAILY_CAP_DOLLARS = 5;
const MICRODOLLARS_PER_DOLLAR = 1_000_000;
const NOW_DAY_OF_MONTH = 11;
const ALLOWANCE =
  DAILY_CAP_DOLLARS * MICRODOLLARS_PER_DOLLAR * NOW_DAY_OF_MONTH;
const MAXIMUM_REASON = 500;
// An invented home, not the owner's.
const STAND_IN = { city: "Columbus", region: "Ohio", countryCode: "US" };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

function typesafe(failure?: Error) {
  const ask = vi.fn<(request: JevRequest) => Promise<unknown>>();
  const createTypeSafeClient = (
    context: TypeSafeCallContext,
  ): TypeSafeClient => {
    const fake = createFakeTypeSafeClient(context);
    return {
      context,
      systemOne: {
        ask: (request, details) => {
          void ask(request);
          return failure === undefined
            ? fake.systemOne.ask(request, details)
            : Promise.reject(failure);
        },
      },
    };
  };
  return { createTypeSafeClient, ask };
}

function handlerWith(client: ReturnType<typeof typesafe>) {
  return createFilterPosting({
    createTypeSafeClient: client.createTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

// The bank's home for most of these tests.
function addHome(): void {
  storeBank(database, STAND_IN);
}

function addProfile(overrides: Partial<NewProfileVersion> = {}): number {
  return insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
    ...overrides,
  }).id;
}

function readPosting(overrides: Partial<ListingRead> = {}): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: "Remote, United States",
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: "A role on a payments team.",
      industry: undefined,
      postedAt: undefined,
      ...overrides,
    },
    NOW.toISOString(),
  );
  return postingId;
}

function locationVerdicts() {
  return database
    .prepare(
      "SELECT posting_id, profile_version_id, outcome, reason FROM filter_verdict WHERE rule = 'location' ORDER BY id",
    )
    .all();
}

function verdictCount(): number {
  return (
    database.prepare("SELECT count(*) AS n FROM filter_verdict").get() as {
      n: number;
    }
  ).n;
}

function modelCalls() {
  return database.prepare("SELECT * FROM model_call").all();
}

function spendAllowance(): void {
  recordModelCall(database, {
    feature: "listing_reading",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    inputTokens: 1,
    outputTokens: 1,
    costMicrodollars: ALLOWANCE,
    postingId: undefined,
    createdAt: NOW.toISOString(),
  });
}

describe("the filter_posting handler, asking Jev about the location", () => {
  beforeEach(addHome);

  test("filters a listing Jev says takes no applicants from the home country, and records the call", async () => {
    const profileId = addProfile();
    const postingId = readPosting({ locationText: "Germany only" });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(locationVerdicts()).toEqual([
      {
        posting_id: postingId,
        profile_version_id: profileId,
        outcome: "filtered",
        reason:
          "The listing does not take applicants who live in the home country.",
      },
    ]);
    expect(modelCalls()).toMatchObject([
      {
        feature: "location_check",
        provider: "typesafe",
        model: "jev-1.16.0",
        cost_microdollars: 42,
        posting_id: postingId,
      },
    ]);
  });

  test("passes a listing Jev says is open to the home country", async () => {
    addProfile();
    const postingId = readPosting({ locationText: "Remote, United States" });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(locationVerdicts()).toMatchObject([
      {
        outcome: "pass",
        reason: "Nothing in the listing rules out applying from home.",
      },
    ]);
    expect(jev.ask).toHaveBeenCalledTimes(2);
  });

  test("sends the bank's home and the listing's place and description, and asks both questions", async () => {
    addProfile();
    const postingId = readPosting({
      locationText: "Columbus, Ohio, USA",
      description: "Hybrid, three days a week.",
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    const [request] = jev.ask.mock.calls[0];
    expect(request.state).toEqual({
      home: { city: "Columbus", region: "Ohio", country: "United States" },
      listing: {
        location: "Columbus, Ohio, USA",
        description: "Hybrid, three days a week.",
      },
    });
    expect(Object.keys(request.questions)).toEqual([
      "applicant_country_accepted",
      "in_person_reachable",
    ]);
  });

  test("asks only the country question when the bank has no home city", async () => {
    storeBank(database, { ...STAND_IN, city: "" }, "1.1.0");
    const postingId = readPosting();
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(Object.keys(jev.ask.mock.calls[0][0].questions)).toEqual([
      "applicant_country_accepted",
    ]);
  });

  test("stores the verdicts of one run with the same profile version id", async () => {
    addProfile();
    const latest = addProfile();
    const postingId = readPosting();

    await handlerWith(typesafe())(database, NOW, { postingId });

    expect(
      database
        .prepare(
          "SELECT rule, profile_version_id FROM filter_verdict ORDER BY id",
        )
        .all(),
    ).toEqual([
      { rule: "closed", profile_version_id: latest },
      { rule: "salary", profile_version_id: latest },
      { rule: "location", profile_version_id: latest },
    ]);
  });
});

describe("the filter_posting handler, when no call is made", () => {
  beforeEach(addHome);

  test("passes a listing whose place and description are both empty", async () => {
    addProfile();
    const postingId = readPosting({
      locationText: " ",
      description: undefined,
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(locationVerdicts()).toMatchObject([
      { outcome: "pass", reason: "The listing gives no place." },
    ]);
    expect(jev.ask).not.toHaveBeenCalled();
  });

  test("asks about a listing with a description and no place", async () => {
    addProfile();
    const postingId = readPosting({ locationText: undefined });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.ask).toHaveBeenCalledTimes(2);
  });

  test("passes over the model budget, with no call and no row", async () => {
    addProfile();
    spendAllowance();
    const postingId = readPosting({ locationText: "Germany only" });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(locationVerdicts()).toMatchObject([
      { outcome: "pass", reason: "Skipped: over the model budget." },
    ]);
    expect(jev.ask).not.toHaveBeenCalled();
    expect(modelCalls()).toHaveLength(1);
  });

  test("still calls Jev over the budget for a task with ignoreBudget", async () => {
    addProfile();
    spendAllowance();
    const postingId = readPosting({ locationText: "Germany only" });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId, ignoreBudget: true });

    expect(locationVerdicts()).toMatchObject([{ outcome: "filtered" }]);
    expect(jev.ask).toHaveBeenCalledTimes(1);
  });

  test("makes no call and stores no location verdict for a posting the salary rule filtered", async () => {
    addProfile({ minimumSalaryCents: 16_000_000 });
    const postingId = readPosting({
      salaryMinimumCents: 12_000_000,
      salaryMaximumCents: 15_000_000,
      salaryPeriod: "year",
      salaryCurrency: "USD",
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.ask).not.toHaveBeenCalled();
    expect(locationVerdicts()).toEqual([]);
    expect(verdictCount()).toBe(2);
  });

  test("makes no call and stores no location verdict for a closed listing", async () => {
    addProfile();
    const postingId = readPosting({ isOpen: false });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.ask).not.toHaveBeenCalled();
    expect(locationVerdicts()).toEqual([]);
    expect(verdictCount()).toBe(2);
  });
});

describe("the filter_posting handler, when the call fails", () => {
  beforeEach(addHome);

  test("passes with the error's message, makes one try, and ends done", async () => {
    addProfile();
    const postingId = readPosting();
    const jev = typesafe(new Error("TypeSafe returned 500: Broken."));

    await expect(
      handlerWith(jev)(database, NOW, { postingId }),
    ).resolves.toBeUndefined();

    expect(locationVerdicts()).toMatchObject([
      {
        outcome: "pass",
        reason: "The location check failed: TypeSafe returned 500: Broken.",
      },
    ]);
    expect(jev.ask).toHaveBeenCalledTimes(2);
    expect(verdictCount()).toBe(3);
  });

  test("cuts the reason to 500 characters", async () => {
    addProfile();
    const postingId = readPosting();
    const jev = typesafe(new Error("x".repeat(MAXIMUM_REASON * 2)));

    await handlerWith(jev)(database, NOW, { postingId });

    const [verdict] = locationVerdicts() as { reason: string }[];
    expect(verdict.reason).toHaveLength(MAXIMUM_REASON);
    expect(verdict.reason).toMatch(/^The location check failed: x+$/);
  });
});

describe("the filter_posting handler, run again", () => {
  beforeEach(addHome);

  test("run twice, calls Jev once and adds no row", async () => {
    addProfile();
    const postingId = readPosting({ locationText: "Germany only" });
    const jev = typesafe();
    const handler = handlerWith(jev);

    await handler(database, NOW, { postingId });
    const rowsAfterFirst = verdictCount();
    await handler(database, NOW, { postingId });

    expect(jev.ask).toHaveBeenCalledTimes(1);
    expect(verdictCount()).toBe(rowsAfterFirst);
    expect(modelCalls()).toHaveLength(1);
  });

  test("keeps a failed check as it is, and does not try again", async () => {
    addProfile();
    const postingId = readPosting();
    await handlerWith(typesafe(new Error("Down.")))(database, NOW, {
      postingId,
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.ask).toHaveBeenCalledTimes(1);
    expect(Object.keys(jev.ask.mock.calls[0][0].questions)).toEqual([
      "other_employer",
    ]);
    expect(locationVerdicts()).toHaveLength(1);
  });

  test("with a location verdict already stored, makes no call and stores the other two", async () => {
    const profileId = addProfile();
    const postingId = readPosting();
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: profileId,
      rule: "location",
      outcome: "pass",
      reason: "Stored earlier.",
      createdAt: NOW.toISOString(),
    });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.ask).toHaveBeenCalledTimes(1);
    expect(Object.keys(jev.ask.mock.calls[0][0].questions)).toEqual([
      "other_employer",
    ]);
    expect(verdictCount()).toBe(3);
    expect(locationVerdicts()).toMatchObject([{ reason: "Stored earlier." }]);
  });

  test("after a newer profile version, checks the location again", async () => {
    addProfile();
    const postingId = readPosting();
    const jev = typesafe();
    const handler = handlerWith(jev);
    await handler(database, NOW, { postingId });
    addProfile();

    await handler(database, NOW, { postingId });

    expect(jev.ask).toHaveBeenCalledTimes(3);
    expect(locationVerdicts()).toHaveLength(2);
  });
});
