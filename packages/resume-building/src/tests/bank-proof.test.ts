// The two asks that the bank itself proves: years of experience by the job
// dates, and a degree by the education or the dates (records 0142, 0166).
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, test } from "vitest";
import { askOf, bankOf, bulletOf, jobOf, NOW, pick } from "./small-bank.ts";

const BULLET = bulletOf("forms", "Built the forms.", { technology: ["React"] });
const DEGREE = {
  institution: "Northfield State University",
  area: "Design",
  studyType: "Bachelor of Fine Arts",
  location: "Springfield, IL",
};

// The earliest job started eight years before the build.
const BANK = bankOf([
  jobOf("first", [BULLET], { startDate: "2018-12" }),
  jobOf("latest", [], { startDate: "2022-01" }),
]);

function askedWith(name: string, quotes: readonly string[]): AskRow {
  return {
    ...askOf(1, name, "required", "duty"),
    quotes: JSON.stringify(quotes),
  };
}

function coverageIn(bank: ResumeBank, ask: AskRow) {
  return pick(bank, [ask]).asks[0]?.coverage;
}

const experience = (...quotes: string[]) =>
  askedWith("professional experience", quotes);

describe("professional experience", () => {
  test("counts eight whole years on the day of the build", () => {
    expect(NOW.toISOString()).toContain("2026-12-23");
    expect(coverageIn(BANK, experience("8 years"))).toBe("proven");
    expect(coverageIn(BANK, experience("9 years"))).toBe("none");
  });

  test.each([
    "8+ years",
    "8-10 years",
    "8–10 years",
    "between eight and ten years",
    "at least five (5) years",
    "six or more yrs",
  ])("is proven by dates for %j", (quote) => {
    expect(coverageIn(BANK, experience(quote))).toBe("proven");
  });

  test.each([
    ["10+ years", ["10+ years"]],
    ["the higher of two quotes", ["5 years", "10 years"]],
    ["a quote with no number", ["years of professional experience"]],
  ])("is not proven by dates for %s", (_case, quotes) => {
    expect(coverageIn(BANK, experience(...quotes))).toBe("none");
  });

  test("is not proven with a bank that has no dated job", () => {
    const undated = bankOf([jobOf("only", [BULLET], { startDate: undefined })]);

    expect(coverageIn(undated, experience("5 years"))).toBe("none");
  });

  test.each([
    ["React", askOf(1, "React", "required")],
    ["a people ask", askOf(1, "mentoring", "required", "people")],
    ["an ask named other", { ...experience(), is_other: 1 as const }],
  ])("leaves %s to its bullets, whatever years it quotes", (_name, ask) => {
    const quoted = { ...ask, quotes: JSON.stringify(["5 years of React"]) };
    const bank = bankOf([jobOf("first", [], { startDate: "2014-01" })]);

    expect(coverageIn(bank, quoted)).toBe("none");
  });

  test("picks the same bullets with and without the rule, and keeps the missed row", () => {
    const bank = bankOf(
      [jobOf("first", [], { startDate: "2014-01" })],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("near", "Ran 3 releases."),
            bulletOf("off", "Ran a release."),
            bulletOf("plain", "Kept the notes."),
          ],
        },
      ],
    );
    const grades = ["near", "off"].map((bulletKey) => ({
      askId: 1,
      bulletKey,
      match: "soft" as const,
      reason: "Close.",
    }));

    const proven = pick(bank, [experience("5 years")], grades);
    const unproven = pick(bank, [experience("many years")], grades);

    expect(proven.asks).toEqual([{ askId: 1, coverage: "proven" }]);
    expect(unproven.asks).toEqual([{ askId: 1, coverage: "soft" }]);
    expect(proven.bullets).toEqual(unproven.bullets);
    expect(proven.bullets.map(({ placement }) => placement)).toEqual([
      "page",
      "missed",
    ]);
  });
});

describe("degree or education", () => {
  const bank = { ...BANK, education: [DEGREE] };
  const degree = (...quotes: string[]) =>
    askedWith("degree or education", quotes);

  test("is proven by a degree that fits, with no bullet that matches", () => {
    expect(coverageIn(bank, degree("Bachelor's degree"))).toBe("proven");
    expect(coverageIn(bank, degree("Degree in Design"))).toBe("proven");
  });

  test.each(["Bachelor's degree in Nursing", "AWS certification"])(
    "is not proven for %j",
    (quote) => {
      expect(coverageIn(bank, degree(quote))).toBe("none");
    },
  );

  test("is not proven with no degree in the bank", () => {
    expect(coverageIn(BANK, degree("Bachelor's degree"))).toBe("none");
  });

  test("is proven by the job dates where the posting accepts experience", () => {
    const quote = "Degree in Nursing or equivalent practical experience";

    expect(coverageIn(BANK, degree(quote))).toBe("proven");
  });
});
