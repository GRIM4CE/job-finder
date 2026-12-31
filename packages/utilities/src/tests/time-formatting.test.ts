import { describe, expect, test } from "vitest";
import {
  calendarDateText,
  dateAndClockText,
  dayText,
  elapsedTimeText,
  shortDateText,
  weekdayAndClockText,
  weekStart,
} from "../time-formatting.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("shortDateText", () => {
  test('returns "Dec 2" for a time on December 2', () => {
    expect(shortDateText("2026-12-02T09:30:00.000Z", "UTC")).toBe("Dec 2");
  });
});

describe("calendarDateText", () => {
  test('writes "2026-11-23" as "Nov 23", whatever the process time zone', () => {
    expect(calendarDateText("2026-11-23")).toBe("Nov 23");
  });
});

describe("weekStart", () => {
  test.each([
    ["2026-12-13T00:00:00.000Z", "2026-12-13"],
    ["2026-12-19T23:59:00.000Z", "2026-12-13"],
    ["2026-12-12T23:59:00.000Z", "2026-12-06"],
    ["2027-01-01T12:00:00.000Z", "2026-12-27"],
  ])("gives the Sunday of the week of %s", (time, sunday) => {
    expect(weekStart(time, "UTC")).toBe(sunday);
  });
});

describe("dayText", () => {
  const now = new Date("2026-12-10T15:00:00.000Z");

  test.each([
    ["2026-12-10T00:00:00.000Z", "today"],
    ["2026-12-09T23:59:00.000Z", "yesterday"],
    ["2026-12-05T12:00:00.000Z", "Dec 5"],
  ])("returns the day text of %s", (time, text) => {
    expect(dayText(time, now, "UTC")).toBe(text);
  });

  test("counts calendar days, not hours, so a clock change does not move the answer", () => {
    const twoMinutesLater = new Date("2026-12-10T00:01:00.000Z");
    expect(dayText("2026-12-09T23:59:00.000Z", twoMinutesLater, "UTC")).toBe(
      "yesterday",
    );
  });
});

describe("elapsedTimeText", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");

  function before(milliseconds: number): string {
    return new Date(now.getTime() - milliseconds).toISOString();
  }

  test('returns "just now" for 30 seconds before', () => {
    expect(elapsedTimeText(before(30 * SECOND), now, "UTC")).toBe("just now");
  });

  test('returns "6 min ago" for 6 minutes before', () => {
    expect(elapsedTimeText(before(6 * MINUTE), now, "UTC")).toBe("6 min ago");
  });

  test("rounds minutes and hours down", () => {
    expect(elapsedTimeText(before(MINUTE + 59 * SECOND), now, "UTC")).toBe(
      "1 min ago",
    );
    expect(elapsedTimeText(before(59 * MINUTE + 59 * SECOND), now, "UTC")).toBe(
      "59 min ago",
    );
    expect(elapsedTimeText(before(2 * HOUR + 59 * MINUTE), now, "UTC")).toBe(
      "2 h ago",
    );
  });

  test('returns "2 h ago" for 2 hours before', () => {
    expect(elapsedTimeText(before(2 * HOUR), now, "UTC")).toBe("2 h ago");
  });

  test('returns "23 h ago" just under a day, and the short date from a day on', () => {
    expect(elapsedTimeText(before(23 * HOUR + 59 * MINUTE), now, "UTC")).toBe(
      "23 h ago",
    );
    expect(elapsedTimeText(before(DAY), now, "UTC")).toBe("Dec 9");
  });

  test('returns "Dec 2" for several days before', () => {
    expect(elapsedTimeText("2026-12-02T09:00:00.000Z", now, "UTC")).toBe(
      "Dec 2",
    );
  });

  test('returns "just now" for a time in the future', () => {
    expect(elapsedTimeText(before(-5 * MINUTE), now, "UTC")).toBe("just now");
  });
});

describe("dateAndClockText", () => {
  test("gives the whole date and the 24-hour time in the time zone", () => {
    expect(dateAndClockText("2025-12-04T16:08:00.000Z", "UTC")).toBe(
      "Dec 4, 2025 at 16:08",
    );
    expect(dateAndClockText("2026-01-31T00:05:00.000Z", "UTC")).toBe(
      "Jan 31, 2026 at 00:05",
    );
  });
});

describe("weekdayAndClockText", () => {
  const now = new Date("2025-12-12T14:05:00.000Z");

  test('returns "Tuesday" and "14:05" for a time three days before', () => {
    expect(weekdayAndClockText("2025-12-09T14:05:00.000Z", now, "UTC")).toEqual(
      { day: "Tuesday", clock: "14:05" },
    );
  });

  test('returns "Dec 2" for a time ten days before', () => {
    expect(weekdayAndClockText("2025-12-02T14:05:00.000Z", now, "UTC")).toEqual(
      { day: "Dec 2", clock: "14:05" },
    );
  });

  test("names the weekday for today and for the sixth day before, and the date for the seventh, where a weekday alone would be ambiguous", () => {
    expect(weekdayAndClockText(now.toISOString(), now, "UTC").day).toBe(
      "Friday",
    );
    expect(
      weekdayAndClockText("2025-12-06T23:30:00.000Z", now, "UTC").day,
    ).toBe("Saturday");
    expect(
      weekdayAndClockText("2025-12-05T23:30:00.000Z", now, "UTC").day,
    ).toBe("Dec 5");
  });

  test("uses a 24-hour clock with two digits, including midnight", () => {
    expect(
      weekdayAndClockText("2025-12-11T00:07:00.000Z", now, "UTC").clock,
    ).toBe("00:07");
  });
});
