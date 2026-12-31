import { describe, expect, test } from "vitest";
import { thisWeekText } from "../this-week-words";

const WEDNESDAY = new Date("2026-12-09T15:00:00.000Z");
const SATURDAY = new Date("2026-12-12T20:00:00.000Z");
const EMPTY_WEEKS = [0, 0, 0, 0, 0, 0, 0, 0];

function textFor(overrides: Partial<Parameters<typeof thisWeekText>[0]>) {
  return thisWeekText({
    counts: [...EMPTY_WEEKS, 6],
    goal: 10,
    hasApplications: true,
    now: WEDNESDAY,
    timeZone: "UTC",
    ...overrides,
  });
}

describe("thisWeekText", () => {
  test('says "4 more by Saturday" on a Wednesday', () => {
    expect(textFor({}).strongPart).toBe("4 more by Saturday");
  });

  test('says "4 more by tonight" on a Saturday', () => {
    expect(textFor({ now: SATURDAY }).strongPart).toBe("4 more by tonight");
  });

  test("reads the day in the time zone", () => {
    const lateFridayAtUtc = new Date("2026-12-11T23:30:00.000Z");

    expect(textFor({ now: lateFridayAtUtc, timeZone: "UTC" }).strongPart).toBe(
      "4 more by Saturday",
    );
    expect(
      textFor({ now: lateFridayAtUtc, timeZone: "+02:00" }).strongPart,
    ).toBe("4 more by tonight");
  });

  test.each([10, 12])('says "Goal reached." with %i sent', (sent) => {
    expect(textFor({ counts: [...EMPTY_WEEKS, sent] }).strongPart).toBe(
      "Goal reached.",
    );
  });

  test("counts the weeks at or above the goal among the eight before this one", () => {
    const counts = [10, 12, 9, 0, 10, 3, 11, 9, 6];

    expect(textFor({ counts }).rest).toBe(
      "reaches your goal. You reached it in 4 of the last 8 weeks, and averaged 8 a week.",
    );
  });

  test.each([
    [60, 8],
    [59, 7],
    [0, 0],
  ])("rounds an average of %i over 8 weeks to %i", (total, average) => {
    const counts = [total, 0, 0, 0, 0, 0, 0, 0, 0];

    expect(textFor({ counts }).rest).toContain(
      `averaged ${String(average)} a week`,
    );
  });

  test("leaves out the second sentence when no application exists", () => {
    expect(
      textFor({ counts: [...EMPTY_WEEKS, 0], hasApplications: false }),
    ).toEqual({
      strongPart: "10 more by Saturday",
      rest: "reaches your goal.",
    });
  });

  test("keeps the second sentence at the goal", () => {
    expect(textFor({ counts: [...EMPTY_WEEKS, 10] }).rest).toBe(
      "You reached it in 0 of the last 8 weeks, and averaged 0 a week.",
    );
  });

  test('keeps it, with "0 of the last 8 weeks" and "averaged 0", when applications exist and every count is 0', () => {
    expect(textFor({ counts: [...EMPTY_WEEKS, 0] }).rest).toBe(
      "reaches your goal. You reached it in 0 of the last 8 weeks, and averaged 0 a week.",
    );
  });
});
