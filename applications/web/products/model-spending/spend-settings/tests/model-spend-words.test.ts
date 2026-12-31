import { describe, expect, test } from "vitest";
import {
  dailyLineText,
  dollarsText,
  meterRange,
  meterValueText,
  nextMonthStartText,
} from "../model-spend-words";

describe("dollarsText", () => {
  test("shows dollars with two decimals", () => {
    expect(dollarsText(18_400_000)).toBe("$18.40");
    expect(dollarsText(55_000_000)).toBe("$55.00");
    expect(dollarsText(0)).toBe("$0.00");
    expect(dollarsText(5_000_000)).toBe("$5.00");
  });

  test("rounds to the nearest cent, a half cent up", () => {
    expect(dollarsText(4_999)).toBe("$0.00");
    expect(dollarsText(5_000)).toBe("$0.01");
    expect(dollarsText(450)).toBe("$0.00");
    expect(dollarsText(18_404_999)).toBe("$18.40");
    expect(dollarsText(18_405_000)).toBe("$18.41");
    expect(dollarsText(999_999)).toBe("$1.00");
  });

  test("keeps a leading zero in the cents, and larger amounts whole", () => {
    expect(dollarsText(1_050_000)).toBe("$1.05");
    expect(dollarsText(1_234_560_000)).toBe("$1234.56");
  });

  test("shows an amount below 0 as 0", () => {
    expect(dollarsText(-3_000_000)).toBe("$0.00");
  });
});

describe("nextMonthStartText", () => {
  test("is the month after the UTC month of now, and 1", () => {
    expect(nextMonthStartText(new Date("2026-12-11T12:00:00Z"))).toBe(
      "January 1",
    );
    expect(nextMonthStartText(new Date("2026-01-31T23:59:59Z"))).toBe(
      "February 1",
    );
    expect(nextMonthStartText(new Date("2026-02-01T00:00:00Z"))).toBe(
      "March 1",
    );
  });

  test("goes from December to January, and reads the month in UTC", () => {
    expect(nextMonthStartText(new Date("2026-12-31T23:59:59.999Z"))).toBe(
      "January 1",
    );
    expect(nextMonthStartText(new Date("2027-01-01T00:00:00.000Z"))).toBe(
      "February 1",
    );
    expect(nextMonthStartText(new Date("2026-11-30T23:59:59.999Z"))).toBe(
      "December 1",
    );
  });
});

describe("dailyLineText", () => {
  test("says the daily cap, the carry forward and the first day of next month", () => {
    expect(dailyLineText(5, new Date("2026-12-11T12:00:00Z"))).toBe(
      "$5.00 a day. Days you don't use carry forward, and the budget starts fresh on January 1.",
    );
    expect(dailyLineText(12, new Date("2026-06-02T12:00:00Z"))).toBe(
      "$12.00 a day. Days you don't use carry forward, and the budget starts fresh on July 1.",
    );
  });
});

describe("meterValueText", () => {
  test("gives the spend and the allowance", () => {
    expect(meterValueText(18_400_000, 55_000_000)).toBe("$18.40 of $55.00");
  });
});

describe("meterRange", () => {
  test("is the spend out of the allowance", () => {
    expect(meterRange(18_400_000, 55_000_000)).toEqual({
      value: 18_400_000,
      max: 55_000_000,
    });
    expect(meterRange(0, 55_000_000)).toEqual({ value: 0, max: 55_000_000 });
  });

  test("never has a value past the allowance, though the spend may be", () => {
    expect(meterRange(70_000_000, 55_000_000)).toEqual({
      value: 55_000_000,
      max: 55_000_000,
    });
  });

  test("with an allowance of 0 is empty for no spend and full for any", () => {
    expect(meterRange(0, 0)).toEqual({ value: 0, max: 1 });
    expect(meterRange(10, 0)).toEqual({ value: 1, max: 1 });
  });
});
