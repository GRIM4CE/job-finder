import { describe, expect, test } from "vitest";
import {
  assertModelHasPrice,
  callCostMicrodollars,
} from "../anthropic-prices.ts";

describe("callCostMicrodollars", () => {
  test("costs 2,000 input and 500 output tokens on claude-haiku-5-5 450 microdollars", () => {
    expect(callCostMicrodollars("claude-haiku-5-5", 2000, 500)).toBe(450);
  });

  test("is 0 for no tokens", () => {
    expect(callCostMicrodollars("claude-haiku-5-5", 0, 0)).toBe(0);
  });

  test("charges a million input tokens 100,000 and a million output tokens 500,000", () => {
    expect(callCostMicrodollars("claude-haiku-5-5", 1_000_000, 0)).toBe(
      100_000,
    );
    expect(callCostMicrodollars("claude-haiku-5-5", 0, 1_000_000)).toBe(
      500_000,
    );
  });

  test("rounds a fraction of a microdollar up", () => {
    expect(callCostMicrodollars("claude-haiku-5-5", 1, 0)).toBe(1);
    expect(callCostMicrodollars("claude-haiku-5-5", 0, 1)).toBe(1);
    expect(callCostMicrodollars("claude-haiku-5-5", 2001, 500)).toBe(451);
    expect(callCostMicrodollars("claude-haiku-5-5", 10, 1)).toBe(2);
  });

  test("costs 3,000 input and 1,000 output tokens on claude-opus-5-6 32,000 microdollars", () => {
    expect(callCostMicrodollars("claude-opus-5-6", 3000, 1000)).toBe(32_000);
  });

  test("charges a million Opus 5.6 input tokens 4,000,000 and a million output tokens 20,000,000", () => {
    expect(callCostMicrodollars("claude-opus-5-6", 1_000_000, 0)).toBe(
      4_000_000,
    );
    expect(callCostMicrodollars("claude-opus-5-6", 0, 1_000_000)).toBe(
      20_000_000,
    );
  });

  test("charges a million Sonnet 5.6 input tokens 2,000,000 and a million output tokens 10,000,000", () => {
    expect(callCostMicrodollars("claude-sonnet-5-6", 1_000_000, 0)).toBe(
      2_000_000,
    );
    expect(callCostMicrodollars("claude-sonnet-5-6", 0, 1_000_000)).toBe(
      10_000_000,
    );
  });

  test.each([
    ["claude-haiku-5-5", 125_000, 10_000, 625],
    ["claude-sonnet-5-6", 2_500_000, 100_000, 12_000],
    ["claude-opus-5-6", 5_000_000, 200_000, 24_000],
  ])(
    "on %s charges a million cache write tokens %d and a million cache read tokens %d, and adds them to the other two counts",
    (model, write, read, all) => {
      expect(callCostMicrodollars(model, 0, 0, 1_000_000, 0)).toBe(write);
      expect(callCostMicrodollars(model, 0, 0, 0, 1_000_000)).toBe(read);
      expect(callCostMicrodollars(model, 1000, 200, 3000, 5000)).toBe(all);
    },
  );

  test("rounds up once, after the four parts are added", () => {
    // 0.1, 0.5, 0.125 and 0.01 of a microdollar.
    expect(callCostMicrodollars("claude-haiku-5-5", 1, 1, 1, 1)).toBe(1);
    // 2, 10, 2.5 and 0.1.
    expect(callCostMicrodollars("claude-sonnet-5-6", 1, 1, 1, 1)).toBe(15);
    // 4, 20, 5 and 0.2.
    expect(callCostMicrodollars("claude-opus-5-6", 1, 1, 1, 1)).toBe(30);
  });

  test("has no price for claude-opus-5-5", () => {
    expect(() => callCostMicrodollars("claude-opus-5-5", 1, 1)).toThrow(
      /claude-opus-5-5/,
    );
  });

  test("throws for a model with no price, naming it", () => {
    expect(() => callCostMicrodollars("claude-sonnet-5-5", 1, 1)).toThrow(
      /claude-sonnet-5-5/,
    );
    expect(() => callCostMicrodollars("toString", 1, 1)).toThrow(/toString/);
  });
});

describe("assertModelHasPrice", () => {
  test("accepts a model with a price and throws for one without", () => {
    expect(() => assertModelHasPrice("claude-haiku-5-5")).not.toThrow();
    expect(() => assertModelHasPrice("gpt-nothing")).toThrow(/gpt-nothing/);
  });
});
