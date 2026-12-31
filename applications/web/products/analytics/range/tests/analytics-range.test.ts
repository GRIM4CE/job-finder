import { describe, expect, test } from "vitest";
import {
  RANGE_WEEK_COUNTS,
  rangeAddress,
  rangeDatesText,
  readAnalyticsRange,
} from "../analytics-range";

describe("readAnalyticsRange", () => {
  test.each([
    "two-weeks",
    "month",
    "three-months",
    "six-months",
    "year",
  ] as const)("returns %s", (range) => {
    expect(readAnalyticsRange(range)).toBe(range);
  });

  test.each([undefined, "", "years", "week", ["year"], ["two-weeks", "year"]])(
    "returns two-weeks for %j",
    (value) => {
      expect(readAnalyticsRange(value)).toBe("two-weeks");
    },
  );
});

describe("RANGE_WEEK_COUNTS", () => {
  test("is 2, 4, 13, 26 and 52 weeks", () => {
    expect(Object.values(RANGE_WEEK_COUNTS)).toEqual([2, 4, 13, 26, 52]);
  });
});

describe("rangeAddress", () => {
  test("leaves the parameter out for 2 weeks", () => {
    expect(rangeAddress("two-weeks")).toBe("/analytics");
    expect(rangeAddress("six-months")).toBe("/analytics?range=six-months");
    expect(rangeAddress("three-months")).toBe("/analytics?range=three-months");
  });
});

describe("rangeDatesText", () => {
  const WEDNESDAY = new Date("2026-12-09T15:00:00.000Z");

  test.each(["UTC", "-05:00"])(
    "writes a first Sunday of Nov 22 as Nov 22 in %s",
    (timeZone) => {
      expect(rangeDatesText("2026-11-22", WEDNESDAY, timeZone)).toBe(
        "Nov 22 to Dec 9",
      );
    },
  );

  test("writes the year of a first Sunday in an earlier year", () => {
    expect(rangeDatesText("2025-12-14", WEDNESDAY, "UTC")).toBe(
      "Dec 14, 2025 to Dec 9",
    );
  });

  test("reads today in the time zone", () => {
    const lateTuesday = new Date("2026-12-09T03:00:00.000Z");
    expect(rangeDatesText("2026-12-07", lateTuesday, "-05:00")).toBe(
      "Dec 7 to Dec 8",
    );
  });

  test("writes the 2 weeks range as last week's Sunday to today", () => {
    expect(rangeDatesText("2026-11-29", WEDNESDAY, "UTC")).toBe(
      "Nov 29 to Dec 9",
    );
  });
});
