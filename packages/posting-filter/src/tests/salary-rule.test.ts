import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";
import type {
  ListingDetails,
  ListingSalary,
} from "@job-finder/job-posting-client/listing-details";
import { describe, expect, test } from "vitest";
import { checkSalary } from "../salary-rule.ts";

const MINIMUM_CENTS = 11_000_000;

function profileWith(minimumSalaryCents: number | null): ProfileVersionRow {
  return {
    id: 1,
    body: "Ten years building web products.",
    minimum_salary_cents: minimumSalaryCents,
    home_city: null,
    home_country: null,
    picks: null,
    created_at: "2026-12-11T12:00:00.000Z",
  };
}

function detailsWith(salary: ListingSalary | undefined): ListingDetails {
  return {
    isOpen: true,
    locationText: undefined,
    salary,
    description: undefined,
    industry: undefined,
    postedAt: undefined,
  };
}

function yearly(maximumCents: number, currency = "USD"): ListingSalary {
  return { minimumCents: 0, maximumCents, period: "year", currency };
}

function hourly(maximumCents: number): ListingSalary {
  return { minimumCents: 0, maximumCents, period: "hour", currency: "USD" };
}

const profile = profileWith(MINIMUM_CENTS);

describe("checkSalary, when it has nothing to compare", () => {
  test("passes with no profile", () => {
    expect(checkSalary(detailsWith(yearly(1_000_000)), undefined)).toEqual({
      outcome: "pass",
      reason: "No minimum salary in the profile.",
    });
  });

  test("passes with a profile that has no minimum", () => {
    expect(
      checkSalary(detailsWith(yearly(1_000_000)), profileWith(null)),
    ).toEqual({
      outcome: "pass",
      reason: "No minimum salary in the profile.",
    });
  });

  test("checks the minimum before the pay, so no profile and no pay says no minimum", () => {
    expect(checkSalary(detailsWith(undefined), undefined).reason).toBe(
      "No minimum salary in the profile.",
    );
  });

  test("passes a listing that shows no pay", () => {
    expect(checkSalary(detailsWith(undefined), profile)).toEqual({
      outcome: "pass",
      reason: "No pay shown.",
    });
  });

  test("passes pay in another currency, and says which, before it compares anything", () => {
    expect(checkSalary(detailsWith(yearly(100, "EUR")), profile)).toEqual({
      outcome: "pass",
      reason: "Pay is in EUR, not US dollars.",
    });
  });
});

describe("checkSalary, with yearly pay", () => {
  test("filters a top below the minimum", () => {
    expect(checkSalary(detailsWith(yearly(10_999_999)), profile)).toEqual({
      outcome: "filtered",
      reason:
        "Pay tops out at $109,999.99 a year, below the minimum of $110,000.",
    });
  });

  test("passes a top equal to the minimum", () => {
    expect(checkSalary(detailsWith(yearly(MINIMUM_CENTS)), profile)).toEqual({
      outcome: "pass",
      reason:
        "Pay tops out at $110,000 a year, at or above the minimum of $110,000.",
    });
  });

  test("passes a top above the minimum", () => {
    expect(checkSalary(detailsWith(yearly(15_000_000)), profile)).toEqual({
      outcome: "pass",
      reason:
        "Pay tops out at $150,000 a year, at or above the minimum of $110,000.",
    });
  });

  test("passes a top between the minimum and the salary the owner is looking for", () => {
    const wanting = {
      ...profile,
      picks: JSON.stringify({ targetSalaryCents: 14_000_000 }),
    };

    expect(checkSalary(detailsWith(yearly(12_500_000)), wanting)).toEqual({
      outcome: "pass",
      reason:
        "Pay tops out at $125,000 a year, at or above the minimum of $110,000.",
    });
  });

  test("compares the top, not the bottom, of a range", () => {
    const range = {
      minimumCents: 9_000_000,
      maximumCents: 12_000_000,
      period: "year",
      currency: "USD",
    } as const;

    expect(checkSalary(detailsWith(range), profile).outcome).toBe("pass");
  });
});

describe("checkSalary, with hourly pay", () => {
  test("counts 2,080 hours a year, so $50 an hour against $110,000 is filtered at $104,000", () => {
    expect(checkSalary(detailsWith(hourly(5000)), profile)).toEqual({
      outcome: "filtered",
      reason: "Pay tops out at $104,000 a year, below the minimum of $110,000.",
    });
  });

  test("passes $60 an hour against $110,000, at $124,800", () => {
    expect(checkSalary(detailsWith(hourly(6000)), profile)).toEqual({
      outcome: "pass",
      reason:
        "Pay tops out at $124,800 a year, at or above the minimum of $110,000.",
    });
  });
});
