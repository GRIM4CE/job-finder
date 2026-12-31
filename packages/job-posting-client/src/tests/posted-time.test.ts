import { describe, expect, test } from "vitest";
import { postedAtOf } from "../posted-time.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

describe("postedAtOf", () => {
  test.each([
    ["Posted 3 Hours Ago", "2026-12-11T09:00:00.000Z"],
    ["Reposted An Hour Ago", "2026-12-11T11:00:00.000Z"],
    ["25 minutes ago", "2026-12-11T11:35:00.000Z"],
    ["1 day ago", "2026-12-10T12:00:00.000Z"],
    ["Yesterday", "2026-12-10T12:00:00.000Z"],
    ["Posted 2 weeks ago", "2026-11-27T12:00:00.000Z"],
    ["30+ Days Ago", "2026-11-11T12:00:00.000Z"],
    ["Just now", "2026-12-11T12:00:00.000Z"],
  ])("counts %s back from now", (text, expected) => {
    expect(postedAtOf(text, NOW)?.toISOString()).toBe(expected);
  });

  test("takes a day with no time as its last moment", () => {
    expect(postedAtOf("2026-12-09", NOW)?.toISOString()).toBe(
      "2026-12-09T23:59:59.999Z",
    );
  });

  test("reads a date with a time and a zone", () => {
    expect(postedAtOf("2026-12-09T08:00:00-05:00", NOW)?.toISOString()).toBe(
      "2026-12-09T13:00:00.000Z",
    );
  });

  test.each(["2026-12-11", "2027-01-01"])(
    "never gives a time after now, for %s",
    (text) => {
      expect(postedAtOf(text, NOW)).toEqual(NOW);
    },
  );

  test.each([
    undefined,
    "",
    "Over 200 applicants",
    "2026-13-45",
    "99999999 years ago",
  ])("gives nothing for %s", (text) => {
    expect(postedAtOf(text, NOW)).toBeUndefined();
  });
});
