import { describe, expect, test } from "vitest";
import { readMinimumSalary } from "../read-minimum-salary";

describe("readMinimumSalary", () => {
  test("reads an empty field, or spaces, as no minimum", () => {
    expect(readMinimumSalary("")).toEqual({
      isRefused: false,
      cents: undefined,
    });
    expect(readMinimumSalary("   ")).toEqual({
      isRefused: false,
      cents: undefined,
    });
  });

  test("reads whole dollars as cents", () => {
    expect(readMinimumSalary("150000")).toEqual({
      isRefused: false,
      cents: 15_000_000,
    });
    expect(readMinimumSalary(" 0 ")).toEqual({ isRefused: false, cents: 0 });
  });

  test("reads digits grouped in threes with commas, with or without a dollar sign", () => {
    for (const text of ["$150,000", "150,000", "$150000", "$1,000,000", "$0"]) {
      expect(readMinimumSalary(text)).toEqual({
        isRefused: false,
        cents: Number(text.replaceAll(/\D/g, "")) * 100,
      });
    }
  });

  test("reads leading zeros as the number they spell", () => {
    expect(readMinimumSalary("$00,000")).toEqual({
      isRefused: false,
      cents: 0,
    });
    expect(readMinimumSalary("007")).toEqual({ isRefused: false, cents: 700 });
  });

  test("refuses commas in the wrong place, and other symbols", () => {
    for (const text of [
      "1,23",
      "1,2345",
      ",150",
      "150,",
      "1,,000",
      "$$150",
      "$ 150",
      "€150",
      "1 000",
    ]) {
      expect(readMinimumSalary(text)).toEqual({ isRefused: true });
    }
  });

  test("refuses a negative number, a fraction and text", () => {
    expect(readMinimumSalary("-5")).toEqual({ isRefused: true });
    expect(readMinimumSalary("1.5")).toEqual({ isRefused: true });
    expect(readMinimumSalary("abc")).toEqual({ isRefused: true });
    expect(readMinimumSalary("1e3")).toEqual({ isRefused: true });
  });

  test("refuses a number too large to store exactly", () => {
    expect(readMinimumSalary("99999999999999999999")).toEqual({
      isRefused: true,
    });
  });
});
