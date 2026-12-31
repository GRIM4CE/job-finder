import { describe, expect, test } from "vitest";
import {
  assertTypeSafeModelHasPrice,
  typesafeCostMicrodollars,
} from "../typesafe-prices.ts";

describe("typesafeCostMicrodollars", () => {
  test("costs 1,000 input tokens on jev-1.16.0 42 microdollars", () => {
    expect(typesafeCostMicrodollars("jev-1.16.0", 1000)).toBe(42);
  });

  test("is 0 for no tokens and 42,000 for a million", () => {
    expect(typesafeCostMicrodollars("jev-1.16.0", 0)).toBe(0);
    expect(typesafeCostMicrodollars("jev-1.16.0", 1_000_000)).toBe(42_000);
  });

  test("rounds a fraction of a microdollar up", () => {
    expect(typesafeCostMicrodollars("jev-1.16.0", 1)).toBe(1);
    expect(typesafeCostMicrodollars("jev-1.16.0", 1001)).toBe(43);
  });

  test("throws for a model with no price, naming it", () => {
    expect(() => typesafeCostMicrodollars("jev-latest", 1)).toThrow(
      /jev-latest/,
    );
    expect(() => typesafeCostMicrodollars("toString", 1)).toThrow(/toString/);
  });

  test("has no price for jev-1.14.0, which the app asks no more", () => {
    expect(() => typesafeCostMicrodollars("jev-1.14.0", 1000)).toThrow(
      /jev-1\.14\.0/,
    );
  });
});

describe("assertTypeSafeModelHasPrice", () => {
  test("accepts a model with a price and throws for one without", () => {
    expect(() => assertTypeSafeModelHasPrice("jev-1.16.0")).not.toThrow();
    expect(() => assertTypeSafeModelHasPrice("jev-latest")).toThrow(
      /jev-latest/,
    );
  });
});
