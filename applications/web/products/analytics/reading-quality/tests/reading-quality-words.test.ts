import type { ReadingQuality } from "@job-finder/database/reading-quality-queries";
import { describe, expect, test } from "vitest";
import { foundShareText, readingQualityText } from "../reading-quality-words";

// 20 saved jobs with 96% found, no knockout missed and 1 nameless ask in 100.
const WELL: ReadingQuality = {
  savedJobCount: 20,
  mustHaveCount: 100,
  missedMustHaveCount: 4,
  missedKnockoutCount: 0,
  postingsReadCount: 412,
  failedReadCount: 6,
  askCount: 1000,
  otherAskCount: 10,
};
const MISSES = { missedMustHaveCount: 16 };
const KNOCKOUT = { missedKnockoutCount: 1 };
const NAMELESS = { otherAskCount: 31 };
const MUST_HAVES_LINE = "Haiku misses too many must-haves.";
const KNOCKOUT_LINE = "Haiku missed a knockout.";
const NAMELESS_LINE = "Too many asks fit no skill name.";

function textOf(overrides: Partial<ReadingQuality> = {}) {
  return readingQualityText("haiku", { ...WELL, ...overrides });
}

function valueOf(name: string, overrides: Partial<ReadingQuality> = {}) {
  return textOf(overrides).rows.find((row) => row.name === name)?.value;
}

describe("the judgment", () => {
  test("says there are too few saved jobs below 20, with no warning", () => {
    expect(
      textOf({ savedJobCount: 7, ...MISSES, ...KNOCKOUT, ...NAMELESS }),
    ).toMatchObject({
      verdicts: ["Too few saved jobs to judge yet."],
      isWarning: false,
      detail: "7 of the 20 it needs.",
    });
  });

  test("says the reader reads well with 20 saved jobs and no warning", () => {
    expect(textOf()).toMatchObject({
      verdicts: ["Haiku is reading postings well."],
      isWarning: false,
      detail: "It found 96% of the must-haves on your last 20 saved jobs.",
    });
  });

  test.each([
    ["too few must-haves found", MISSES, MUST_HAVES_LINE, "84%"],
    ["a missed knockout", KNOCKOUT, KNOCKOUT_LINE, "96%"],
    ["too many nameless asks", NAMELESS, NAMELESS_LINE, "96%"],
  ])("warns for %s alone", (_name, overrides, line, found) => {
    expect(textOf(overrides)).toMatchObject({
      verdicts: [line],
      isWarning: true,
      detail: `It found ${found} on your last 20 saved jobs.`,
    });
  });

  test("shows all three warnings at once, in order", () => {
    expect(textOf({ ...MISSES, ...KNOCKOUT, ...NAMELESS }).verdicts).toEqual([
      MUST_HAVES_LINE,
      KNOCKOUT_LINE,
      NAMELESS_LINE,
    ]);
  });

  test("names Sonnet when it is the reader", () => {
    const quality = { ...WELL, ...MISSES, ...KNOCKOUT };

    expect(readingQualityText("sonnet", quality).verdicts).toEqual([
      "Sonnet misses too many must-haves.",
      "Sonnet missed a knockout.",
    ]);
    expect(readingQualityText("sonnet", WELL).verdicts).toEqual([
      "Sonnet is reading postings well.",
    ]);
  });

  test("does not warn at exactly 9 in 10 and at exactly 3 in 100", () => {
    expect(
      textOf({ missedMustHaveCount: 10, otherAskCount: 30 }),
    ).toMatchObject({
      verdicts: ["Haiku is reading postings well."],
      isWarning: false,
    });
  });

  test("finds 100% when the jobs had no must-have", () => {
    expect(textOf({ mustHaveCount: 0, missedMustHaveCount: 0 }).detail).toBe(
      "It found 100% of the must-haves on your last 20 saved jobs.",
    );
  });
});

describe("the rounding", () => {
  test("shows 89.9% found as 89%, and warns", () => {
    const text = textOf({ mustHaveCount: 1000, missedMustHaveCount: 101 });

    expect(text.detail).toBe("It found 89% on your last 20 saved jobs.");
    expect(text.verdicts).toEqual([MUST_HAVES_LINE]);
  });

  test("shows 3.1 in 100 as 4 in 100", () => {
    expect(valueOf("Asks that fit no skill name", NAMELESS)).toBe("4 in 100");
  });

  test.each([
    ["no nameless ask", { otherAskCount: 0 }],
    ["no ask", { askCount: 0, otherAskCount: 0 }],
  ])("shows 0 in 100 with %s", (_name, overrides) => {
    expect(valueOf("Asks that fit no skill name", overrides)).toBe("0 in 100");
  });
});

describe("the rows", () => {
  test("stay under the judgment, with too few saved jobs too", () => {
    expect(textOf({ savedJobCount: 7, missedKnockoutCount: 2 }).rows).toEqual([
      { name: "Knockouts missed", value: "2" },
      { name: "Postings read", value: "412" },
      { name: "Reads that failed", value: "6" },
      { name: "Asks that fit no skill name", value: "1 in 100" },
    ]);
  });
});

describe("the share of must-haves found", () => {
  test("is as the card says it, and missing with too few saved jobs", () => {
    expect(foundShareText(WELL)).toBe("96%");
    expect(foundShareText({ ...WELL, savedJobCount: 19 })).toBeUndefined();
  });
});
