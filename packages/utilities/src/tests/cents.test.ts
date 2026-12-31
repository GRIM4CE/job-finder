import { describe, expect, it } from "vitest";
import { fromCents, toCents } from "../cents.ts";

describe("toCents", () => {
  it("turns an amount into whole cents", () => {
    expect(toCents(123.45)).toBe(12_345);
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(0)).toBe(0);
  });

  it("rounds to the nearest cent", () => {
    expect(toCents(0.006)).toBe(1);
    expect(toCents(0.004)).toBe(0);
  });
});

describe("fromCents", () => {
  it("turns cents back into the amount they stand for", () => {
    expect(fromCents(12_345)).toBe(123.45);
    expect(fromCents(0)).toBe(0);
  });

  it("does not round", () => {
    expect(fromCents(1)).toBe(0.01);
    expect(fromCents(12_345.5)).toBe(123.455);
  });
});
