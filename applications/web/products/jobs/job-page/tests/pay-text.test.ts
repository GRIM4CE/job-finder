import { describe, expect, test } from "vitest";
import { payTextOf } from "../pay-text";

const SALARY = {
  salary_minimum_cents: 12_000_000,
  salary_maximum_cents: 15_000_000,
  salary_period: "year",
  salary_currency: "USD",
} as const;

describe("payTextOf", () => {
  test("writes a range a year and a range an hour", () => {
    expect(payTextOf(SALARY)).toBe("$120,000 to $150,000 a year");
    expect(
      payTextOf({
        ...SALARY,
        salary_minimum_cents: 4500,
        salary_maximum_cents: 6000,
        salary_period: "hour",
      }),
    ).toBe("$45 to $60 an hour");
  });

  test("writes another currency with its code and no sign", () => {
    expect(payTextOf({ ...SALARY, salary_currency: "EUR" })).toBe(
      "120,000 to 150,000 EUR a year",
    );
  });

  test("writes a single figure once", () => {
    expect(payTextOf({ ...SALARY, salary_maximum_cents: 12_000_000 })).toBe(
      "$120,000 a year",
    );
    expect(
      payTextOf({
        ...SALARY,
        salary_maximum_cents: 12_000_000,
        salary_currency: "EUR",
        salary_period: "hour",
      }),
    ).toBe("120,000 EUR an hour");
  });

  test.each([
    "salary_minimum_cents",
    "salary_maximum_cents",
    "salary_period",
    "salary_currency",
  ] as const)("returns undefined when %s is null", (column) => {
    expect(payTextOf({ ...SALARY, [column]: null })).toBeUndefined();
  });
});
