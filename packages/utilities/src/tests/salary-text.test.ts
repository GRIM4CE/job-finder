import { describe, expect, it } from "vitest";
import {
  amountText,
  figureText,
  salaryEndText,
  salaryText,
} from "../salary-text.ts";

const YEAR = { period: "year", currency: "USD" } as const;

describe("amountText", () => {
  it.each([
    [12_000_000, "120,000"],
    [4500, "45"],
    [6050, "60.5"],
    [1, "0.01"],
    [0, "0"],
  ])("writes %i cents as %s", (cents, text) => {
    expect(amountText(cents)).toBe(text);
  });
});

describe("figureText", () => {
  it("puts a dollar sign before dollars and nothing before another currency", () => {
    expect(figureText(12_000_000, "USD")).toBe("$120,000");
    expect(figureText(12_000_000, "EUR")).toBe("120,000");
  });
});

describe("salaryEndText", () => {
  it.each([
    [{ period: "year", currency: "USD" }, "a year"],
    [{ period: "hour", currency: "USD" }, "an hour"],
    [{ period: "year", currency: "EUR" }, "EUR a year"],
    [{ period: "hour", currency: "GBP" }, "GBP an hour"],
  ] as const)("ends %j with %s", (salary, text) => {
    expect(salaryEndText(salary)).toBe(text);
  });
});

describe("salaryText", () => {
  it("writes a range a year, as the scorer always has", () => {
    expect(
      salaryText({
        minimumCents: 12_000_000,
        maximumCents: 15_050_000,
        ...YEAR,
      }),
    ).toBe("$120,000 to $150,500 a year");
  });

  it("writes a range an hour", () => {
    expect(
      salaryText({
        minimumCents: 4500,
        maximumCents: 6050,
        period: "hour",
        currency: "USD",
      }),
    ).toBe("$45 to $60.5 an hour");
  });

  it("writes another currency with its code and no sign", () => {
    expect(
      salaryText({
        minimumCents: 9_000_000,
        maximumCents: 11_000_000,
        period: "year",
        currency: "EUR",
      }),
    ).toBe("90,000 to 110,000 EUR a year");
  });

  it("writes a single figure as both ends, because the scorer sends this text to the model and it must not change", () => {
    expect(
      salaryText({
        minimumCents: 12_000_000,
        maximumCents: 12_000_000,
        ...YEAR,
      }),
    ).toBe("$120,000 to $120,000 a year");
  });
});
