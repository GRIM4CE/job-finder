// What the fill of the two latest jobs leaves off the page (record 0147).
import { describe, expect, test } from "vitest";
import {
  askOf,
  bankOf,
  bulletOf,
  gradeOf,
  jobOf,
  pageOf,
  pick,
  rowsOf,
} from "./small-bank.ts";

const react = { technology: ["React"] };

describe("a bullet that matches nothing", () => {
  const MENTORING = askOf(2, "mentoring", "critical", "people");
  const asks = [askOf(1, "React", "required"), MENTORING];
  const plain = (id: string, text: string, year: number) =>
    bulletOf(id, text, { year });

  test("is left off a latest job that has one matching bullet, which shows one", () => {
    const bank = bankOf([
      jobOf("latest", [
        plain("newest", "Ran 9 weekly reviews.", 2026),
        bulletOf("match", "Built in React.", { ...react, year: 2014 }),
        plain("touching", "Sat with the team.", 2025),
      ]),
    ]);

    const picking = pick(bank, asks, [gradeOf(2, "touching", "touches")]);

    expect(pageOf(picking)).toEqual(["match"]);
  });

  test("is not on a latest job with one soft bullet either", () => {
    const bank = bankOf([
      jobOf("latest", [
        plain("newest", "Ran the weekly review.", 2026),
        bulletOf("soft", "Built the forms.", react),
      ]),
    ]);

    expect(pageOf(pick(bank, asks))).toEqual(["soft"]);
  });

  test("is left off a job that is not one of the two latest", () => {
    const bank = bankOf([
      jobOf("latest", [], { startDate: "2024-01" }),
      jobOf("middle", [], { startDate: "2022-01" }),
      jobOf("older", [plain("old", "Ran the weekly review.", 2026)], {
        startDate: "2015-01",
      }),
    ]);

    expect(pageOf(pick(bank, asks))).toEqual([]);
  });

  test.each([
    ["a year in the last five", "recent", ["Ran 9 reviews.", 2019], 2022],
    ["a number", "counted", ["Ran the reviews.", 2025], 2023],
    ["the later year", "later", ["Ran the reviews.", 2022], 2023],
    [
      "its place higher in the file",
      "higher",
      ["Ran the reviews.", 2023],
      2023,
    ],
  ] as const)(
    "is the one a latest job with no match shows, by %s",
    (_case, best, [otherText, otherYear], bestYear) => {
      const text = best === "counted" ? "Ran 9 reviews." : "Ran the reviews.";
      const two = [
        plain(best, text, bestYear),
        plain("other", otherText, otherYear),
      ];
      // The one that is not the best stands higher, but for the last case.
      const bank = bankOf([
        jobOf("latest", best === "higher" ? two : two.toReversed()),
      ]);

      const picking = pick(bank, asks);

      expect(pageOf(picking)).toEqual([best]);
      expect(rowsOf(picking, best)).toMatchObject([
        { placement: "page", askId: null, match: null, reason: null },
      ]);
    },
  );
});
