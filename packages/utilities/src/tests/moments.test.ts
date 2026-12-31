import { describe, expect, it } from "vitest";
import {
  daysAfter,
  daysBefore,
  hoursAfter,
  hoursBefore,
  minutesAfter,
  minutesBefore,
  secondsAfter,
} from "../moments.ts";

const START = "2026-03-10T12:00:00.000Z";

describe("moments", () => {
  it.each([
    ["secondsAfter", secondsAfter, 90, "2026-03-10T12:01:30.000Z"],
    ["minutesAfter", minutesAfter, 90, "2026-03-10T13:30:00.000Z"],
    ["hoursAfter", hoursAfter, 36, "2026-03-12T00:00:00.000Z"],
    ["daysAfter", daysAfter, 30, "2026-04-09T12:00:00.000Z"],
    ["minutesBefore", minutesBefore, 90, "2026-03-10T10:30:00.000Z"],
    ["hoursBefore", hoursBefore, 36, "2026-03-09T00:00:00.000Z"],
    ["daysBefore", daysBefore, 10, "2026-02-28T12:00:00.000Z"],
  ])(
    "%s moves a moment by the right length",
    (_name, move, amount, expected) => {
      expect(move(new Date(START), amount).toISOString()).toBe(expected);
    },
  );

  it.each([
    ["secondsAfter", secondsAfter],
    ["minutesAfter", minutesAfter],
    ["hoursAfter", hoursAfter],
    ["daysAfter", daysAfter],
    ["minutesBefore", minutesBefore],
    ["hoursBefore", hoursBefore],
    ["daysBefore", daysBefore],
  ])("%s leaves the date it was given unchanged", (_name, move) => {
    const given = new Date(START);
    const result = move(given, 5);
    expect(given.toISOString()).toBe(START);
    expect(result).not.toBe(given);
  });

  it("counts a day as 24 hours across a change of clocks", () => {
    expect(
      daysAfter(new Date("2026-03-08T00:00:00.000Z"), 1).toISOString(),
    ).toBe("2026-03-09T00:00:00.000Z");
  });
});
