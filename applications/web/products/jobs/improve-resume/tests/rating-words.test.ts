import type { SkillRating } from "@job-finder/resume-building/skill-ratings";
import { describe, expect, test } from "vitest";
import {
  bulletListOf,
  RATING_KEY,
  ratingLineOf,
  RATINGS_BEING_MADE_TEXT,
  RATINGS_FAILED_TEXT,
  tileRatingOf,
} from "../rating-words";

const shown = (rating: "strong" | "partial", bulletCount: number) =>
  ({ rating, bulletCount, bullets: [] }) as const;
const weak = (isInSkillsList: boolean) =>
  ({ rating: "weak", isInSkillsList }) as const;
const unrated = (isNeverRated: boolean) =>
  ({ rating: "unrated", isNeverRated }) as const;

describe("a panel's line", () => {
  test.each<[SkillRating, string]>([
    [shown("strong", 1), "Strong. 1 bullet shows it."],
    [shown("strong", 5), "Strong. 5 bullets show it."],
    [shown("partial", 1), "Partial. 1 bullet comes close."],
    [shown("partial", 2), "Partial. 2 bullets come close."],
    [weak(false), "Weak. No bullet comes close."],
    [weak(true), "Weak. In your skills list, but no bullet shows it."],
    [unrated(true), "Not rated. Bullets do not show this."],
    [unrated(false), "Not rated yet."],
  ])("starts %o with its words", (rating, line) => {
    expect(ratingLineOf(rating)).toBe(line);
  });
});

test("labels the bullets of a Strong and a Partial panel, and lists none of the others", () => {
  expect(bulletListOf(shown("strong", 2))?.label).toBe("Bullets that show it");
  expect(bulletListOf(shown("partial", 2))?.label).toBe(
    "Closest bullets, and what is missing",
  );
  expect(bulletListOf(weak(true))).toBeUndefined();
  expect(bulletListOf(unrated(false))).toBeUndefined();
});

describe("a large tile", () => {
  test.each<[SkillRating, string | undefined, string | undefined]>([
    [shown("strong", 1), "1 bullet", "Strong"],
    [shown("strong", 5), undefined, "Strong"],
    [shown("partial", 1), undefined, "Partial"],
    [weak(false), "Weak", undefined],
    [unrated(true), "Not rated", undefined],
    [unrated(false), "Not rated", undefined],
  ])(
    "of %o has its corner word, and says the rating where the corner does not",
    (rating, cornerWord, spokenWord) => {
      expect(tileRatingOf(rating)).toEqual({
        tone: rating.rating,
        cornerWord,
        spokenWord,
      });
    },
  );
});

test("has a key for Strong, Partial and Weak, and a line for ratings being made and failed", () => {
  expect(RATING_KEY).toEqual([
    { tone: "strong", word: "Strong" },
    { tone: "partial", word: "Partial" },
    { tone: "weak", word: "Weak" },
  ]);
  expect(RATINGS_BEING_MADE_TEXT).toBe("Your bullets are being rated.");
  expect(RATINGS_FAILED_TEXT).toBe(
    "The ratings of your bullets could not be made.",
  );
});
