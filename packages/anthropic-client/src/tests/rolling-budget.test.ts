import type { Database } from "@job-finder/database/database-connection";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  allowanceSoFar,
  availableBudget,
  isCallOverBudget,
} from "../rolling-budget.ts";

const MICRODOLLARS_PER_DOLLAR = 1_000_000;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function spend(microdollars: number, createdAt: string): void {
  recordModelCall(database, {
    feature: "listing_reading",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    inputTokens: 1,
    outputTokens: 1,
    costMicrodollars: microdollars,
    postingId: undefined,
    createdAt,
  });
}

describe("allowanceSoFar", () => {
  test("is the daily cap times the UTC day of the month", () => {
    expect(allowanceSoFar(new Date("2026-12-11T12:00:00Z"), 5)).toBe(
      55 * MICRODOLLARS_PER_DOLLAR,
    );
    expect(allowanceSoFar(new Date("2026-12-01T00:00:00Z"), 5)).toBe(
      5 * MICRODOLLARS_PER_DOLLAR,
    );
    expect(allowanceSoFar(new Date("2026-12-31T23:59:59Z"), 5)).toBe(
      155 * MICRODOLLARS_PER_DOLLAR,
    );
  });

  test("takes the day in UTC", () => {
    expect(allowanceSoFar(new Date("2026-12-01T00:30:00Z"), 2)).toBe(
      2 * MICRODOLLARS_PER_DOLLAR,
    );
    expect(allowanceSoFar(new Date("2026-11-30T23:30:00Z"), 2)).toBe(
      60 * MICRODOLLARS_PER_DOLLAR,
    );
  });

  test("is 0 for a cap of 0", () => {
    expect(allowanceSoFar(new Date("2026-12-11T12:00:00Z"), 0)).toBe(0);
  });
});

describe("availableBudget", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");

  test("is the cap times the UTC day minus this month's spend", () => {
    spend(18_400_000, "2026-12-03T08:00:00.000Z");
    spend(600_000, "2026-12-11T11:59:00.000Z");

    expect(availableBudget(database, now, 5)).toBe(
      55 * MICRODOLLARS_PER_DOLLAR - 19_000_000,
    );
  });

  test("carries a quiet day's allowance forward", () => {
    const dayOne = new Date("2026-12-01T10:00:00.000Z");
    const dayThree = new Date("2026-12-03T10:00:00.000Z");
    spend(1_000_000, "2026-12-01T09:00:00.000Z");

    expect(availableBudget(database, dayOne, 5)).toBe(4_000_000);
    expect(availableBudget(database, dayThree, 5)).toBe(14_000_000);
  });

  test("is the whole allowance when nothing is spent", () => {
    expect(availableBudget(database, now, 5)).toBe(55_000_000);
  });

  test("may be negative, and is 0 when the spend equals the allowance", () => {
    spend(55_000_000, "2026-12-05T00:00:00.000Z");
    expect(availableBudget(database, now, 5)).toBe(0);

    spend(1, "2026-12-06T00:00:00.000Z");
    expect(availableBudget(database, now, 5)).toBe(-1);
  });

  test("does not count a row from the last moment of the month before", () => {
    spend(40_000_000, "2026-11-30T23:59:59.999Z");

    expect(availableBudget(database, now, 5)).toBe(55_000_000);
  });

  test("starts fresh in a new month, from December to January", () => {
    spend(150_000_000, "2026-12-31T23:59:59.999Z");

    expect(
      availableBudget(database, new Date("2026-12-31T23:59:59.999Z"), 5),
    ).toBe(5_000_000);
    expect(
      availableBudget(database, new Date("2027-01-01T00:00:00.000Z"), 5),
    ).toBe(5_000_000);
  });

  test("is negative at once for a cap of 0 after any spend", () => {
    spend(10, "2026-12-05T00:00:00.000Z");

    expect(availableBudget(database, now, 0)).toBe(-10);
  });
});

describe("isCallOverBudget", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const dailyCapDollars = 5;

  test("is true when the spend has reached the allowance", () => {
    spend(55_000_000, "2026-12-05T00:00:00.000Z");

    expect(
      isCallOverBudget(database, now, {
        isBudgetIgnored: false,
        dailyCapDollars,
      }),
    ).toBe(true);
  });

  test("is false when the spend is under the allowance", () => {
    spend(54_999_999, "2026-12-05T00:00:00.000Z");

    expect(
      isCallOverBudget(database, now, {
        isBudgetIgnored: false,
        dailyCapDollars,
      }),
    ).toBe(false);
  });

  test("is false when the spend has reached it but the budget is ignored", () => {
    spend(55_000_000, "2026-12-05T00:00:00.000Z");

    expect(
      isCallOverBudget(database, now, {
        isBudgetIgnored: true,
        dailyCapDollars,
      }),
    ).toBe(false);
  });
});
