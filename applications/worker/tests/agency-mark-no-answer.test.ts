import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  type MockInstance,
  test,
  vi,
} from "vitest";
import { failFilterPosting } from "../filter-posting-handler.ts";
import {
  addProfile,
  agencyCalls,
  agencyModelCalls,
  AGENCY_FAILURE,
  EMPLOYER_DESCRIPTION,
  handlerWith,
  marks,
  readPosting,
  readTaskCount,
  spendAllowance,
  typesafe,
  verdictOutcomes,
} from "./agency-state.ts";
import { NOW } from "./listing-state.ts";

let database: Database;
let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  database = openTestDatabase();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

describe("the filter_posting task, when there is no answer", () => {
  test("stores no mark when the call fails, logs one line and still stores the verdicts and queues the read", async () => {
    addProfile(database);
    const postingId = readPosting(database);
    const jev = typesafe("agency_check");

    await expect(
      handlerWith(jev)(database, NOW, { postingId }),
    ).resolves.toBeUndefined();

    expect(marks(database)).toEqual([]);
    expect(verdictOutcomes(database)).toEqual(["pass", "pass", "pass"]);
    expect(readTaskCount(database)).toBe(1);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(`posting ${String(postingId)} `),
    );
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(AGENCY_FAILURE),
    );
    expect(agencyModelCalls(database)).toEqual([]);
  });

  test("makes the call again on a later run after a failed call", async () => {
    addProfile(database);
    const postingId = readPosting(database);
    await handlerWith(typesafe("agency_check"))(database, NOW, { postingId });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(agencyCalls(jev)).toHaveLength(1);
    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
    expect(readTaskCount(database)).toBe(1);
  });

  test("stores no mark, makes no call and no client over the model budget", async () => {
    addProfile(database, false);
    spendAllowance(database);
    const postingId = readPosting(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.createTypeSafeClient).not.toHaveBeenCalled();
    expect(marks(database)).toEqual([]);
    expect(verdictOutcomes(database)).toEqual(["pass", "pass", "pass"]);
    expect(readTaskCount(database)).toBe(1);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test("makes the call over the budget for a task with ignoreBudget", async () => {
    addProfile(database, false);
    spendAllowance(database);
    const postingId = readPosting(database);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId, ignoreBudget: true });

    expect(agencyCalls(jev)).toHaveLength(1);
    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
  });

  test("marks an industry that settles it over the budget", async () => {
    addProfile(database, false);
    spendAllowance(database);
    const postingId = readPosting(database, {
      industry: "Staffing and Recruiting",
    });

    await handlerWith(typesafe())(database, NOW, { postingId });

    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
  });

  test.each([undefined, "", "   "])(
    "makes no call and stores no mark for a description of %j with another industry",
    async (description) => {
      addProfile(database, false);
      const postingId = readPosting(database, { description });
      const jev = typesafe();

      await handlerWith(jev)(database, NOW, { postingId });

      expect(jev.createTypeSafeClient).not.toHaveBeenCalled();
      expect(marks(database)).toEqual([]);
      expect(readTaskCount(database)).toBe(1);
    },
  );

  test("stores a mark when the location call fails", async () => {
    addProfile(database);
    const postingId = readPosting(database);

    await handlerWith(typesafe("location_check"))(database, NOW, { postingId });

    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
  });
});

describe("the filter_posting task, run again", () => {
  test("makes one agency call and stores one mark", async () => {
    addProfile(database);
    const postingId = readPosting(database);
    const jev = typesafe();
    const handler = handlerWith(jev);

    await handler(database, NOW, { postingId });
    await handler(database, NOW, { postingId });

    expect(agencyCalls(jev)).toHaveLength(1);
    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 1 }]);
    expect(agencyModelCalls(database)).toHaveLength(1);
  });

  test("leaves a mark of 0 as it is", async () => {
    addProfile(database);
    const postingId = readPosting(database, {
      description: EMPLOYER_DESCRIPTION,
    });
    const jev = typesafe();
    const handler = handlerWith(jev);

    await handler(database, NOW, { postingId });
    await handler(database, NOW, { postingId });

    expect(agencyCalls(jev)).toHaveLength(1);
    expect(marks(database)).toEqual([{ posting_id: postingId, is_agency: 0 }]);
  });
});

describe("failFilterPosting", () => {
  test("after the last failed try stores passing verdicts and no mark", () => {
    addProfile(database);
    const postingId = readPosting(database);

    failFilterPosting(database, NOW, { postingId }, "The task broke.");

    expect(
      database.prepare("SELECT rule, outcome FROM filter_verdict").all(),
    ).toEqual([
      { rule: "closed", outcome: "pass" },
      { rule: "salary", outcome: "pass" },
      { rule: "location", outcome: "pass" },
    ]);
    expect(marks(database)).toEqual([]);
  });
});
