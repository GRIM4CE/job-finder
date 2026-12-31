import { describe, expect, test } from "vitest";
import { daysSentence, weeksSentence } from "../weekly-graph-words";

const WEEK_STARTS = ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"];
const NO_INTERVIEWS = "No interviews live now.";

function textOf(parts: ReturnType<typeof daysSentence> | undefined): string {
  return (parts ?? []).map((part) => part.text).join("");
}

function strongTextsOf(parts: ReturnType<typeof daysSentence>): string[] {
  return parts.filter((part) => part.isStrong).map((part) => part.text);
}

function weeks(overrides: Partial<Parameters<typeof weeksSentence>[0]> = {}) {
  return weeksSentence({
    counts: [10, 3, 12, 6],
    weekStarts: WEEK_STARTS,
    firstApplicationWeek: "2026-11-16",
    goal: 10,
    liveCounts: [0, 0, 0, 0],
    liveNow: 0,
    ...overrides,
  });
}

describe("weeksSentence, the goal sentence", () => {
  test("counts the weeks before this one that reached the goal", () => {
    const parts = weeks();

    expect(textOf(parts)).toBe(
      `${NO_INTERVIEWS} You reached 10 in 2 of 3 finished weeks.`,
    );
    expect(strongTextsOf(parts)).toEqual([
      "No interviews live now",
      "10",
      "2 of 3",
    ]);
  });

  test("counts only the weeks from the week of the first application", () => {
    const parts = weeks({
      counts: [0, 0, 10, 6],
      firstApplicationWeek: "2026-11-30",
    });

    expect(textOf(parts)).toBe(
      `${NO_INTERVIEWS} You reached 10 in 1 of 1 finished week.`,
    );
  });

  test("says 0 of 1 finished week", () => {
    const parts = weeks({
      counts: [0, 0, 3, 6],
      firstApplicationWeek: "2026-11-30",
    });

    expect(textOf(parts)).toBe(
      `${NO_INTERVIEWS} You reached 10 in 0 of 1 finished week.`,
    );
  });

  test("is left out when no week has finished since the first application", () => {
    const parts = weeks({
      counts: [0, 0, 0, 6],
      firstApplicationWeek: "2026-12-07",
    });

    expect(textOf(parts)).toBe(NO_INTERVIEWS);
  });
});

describe("weeksSentence, the interviews sentence", () => {
  test.each([
    [2, [0, 4, 3, 2], "**2 interviews live now**, down from 4 at the busiest."],
    [1, [0, 1, 0, 1], "**1 interview live now**, the most in this range."],
    [
      0,
      [0, 3, 1, 0],
      "**No interviews live now**, down from 3 at the busiest.",
    ],
    [0, [0, 0, 0, 0], "**No interviews live now**."],
    [3, [1, 2, 3, 3], "**3 interviews live now**, the most in this range."],
  ])(
    "with %i live now and weeks %j says %s",
    (liveNow, liveCounts, expected) => {
      const parts = weeks({
        counts: [0, 0, 0, 6],
        firstApplicationWeek: "2026-12-07",
        liveCounts,
        liveNow,
      });

      expect(
        parts
          .map((part) => (part.isStrong ? `**${part.text}**` : part.text))
          .join(""),
      ).toBe(expected);
    },
  );

  test.each([
    [2, [1, 4, 3, 2], "**2 interviews live now**, down from 4 at the busiest."],
    [1, [0, 1, 0, 1], "**1 interview live now**, the most in this range."],
    [
      0,
      [0, 3, 1, 0],
      "**No interviews live now**, down from 3 at the busiest.",
    ],
    [0, [0, 0, 0, 0], "**No interviews live now**."],
  ])(
    "with %i live now and weeks %j is followed by the goal sentence",
    (liveNow, liveCounts, first) => {
      const parts = weeks({ liveCounts, liveNow });

      expect(
        parts
          .map((part) => (part.isStrong ? `**${part.text}**` : part.text))
          .join(""),
      ).toBe(`${first} You reached **10** in **2 of 3** finished weeks.`);
    },
  );

  test("starts with the interviews and puts the goal sentence second", () => {
    const parts = weeks({ liveCounts: [1, 4, 3, 2], liveNow: 2 });

    expect(textOf(parts)).toBe(
      "2 interviews live now, down from 4 at the busiest. You reached 10 in 2 of 3 finished weeks.",
    );
    expect(strongTextsOf(parts)).toEqual([
      "2 interviews live now",
      "10",
      "2 of 3",
    ]);
  });
});

describe("daysSentence", () => {
  test.each([
    [6, 2, "6 applications in the last 2 weeks, with 2 interviews live now."],
    [1, 1, "1 application in the last 2 weeks, with 1 interview live now."],
    [0, 0, "0 applications in the last 2 weeks, with none live now."],
  ])("says %i sent and %i live as %s", (sent, liveNow, text) => {
    const parts = daysSentence(sent, liveNow);

    expect(textOf(parts)).toBe(text);
    expect(strongTextsOf(parts)).toEqual([
      text.slice(0, text.indexOf(" in the")),
    ]);
  });
});
