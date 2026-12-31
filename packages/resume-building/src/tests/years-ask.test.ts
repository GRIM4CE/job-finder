import { describe, expect, test } from "vitest";
import { isYearsAskMet, statedYearsOf } from "../years-ask.ts";

describe("statedYearsOf", () => {
  test.each([
    ["8 years", 8],
    ["8 Years", 8],
    ["1 year", 1],
    ["3 yrs", 3],
    ["1 YR", 1],
    ["Eight years", 8],
    ["twenty years", 20],
    ["nineteen years", 19],
    ["5+ years", 5],
    ["5 + years", 5],
    ["5 or more years", 5],
    ["5 plus years", 5],
    ["5-plus years", 5],
    ["five (5) years", 5],
    ["(5) years", 5],
    ["[five] years", 5],
    ["5-year record", 5],
    ["5years", 5],
    ["3-5 years", 3],
    ["3 - 5 years", 3],
    ["3–5 years", 3],
    ["3—5 years", 3],
    ["3 to 5 years", 3],
    ["3-to-5 years", 3],
    ["two or three years", 2],
    ["between 3 and 5 years", 3],
    ["Between three and five years", 3],
    ["five (5) to seven (7) years", 5],
    ["between five (5) and ten (10) years", 5],
    ["10-15+ years", 10],
    ["3 and 5 years", 5],
    ["2 years of React, 6 years in all", 6],
    ["3 to 5 years, with 4 years of management", 4],
    ["3 years to 5 years", 3],
    ["between 3 years and 5 years", 3],
    ["3+ to 5 years", 3],
    ["10 years, 5 years in a lead role", 10],
    ["5 to 7+ years", 5],
    ["3 - 5+ yrs.", 3],
    ["10 or more years", 10],
    ["6 (six) or more years", 6],
    ["2.5-3 years", 3],
  ])("reads %j as %i", (quote, years) => {
    expect(statedYearsOf([quote])).toBe(years);
  });

  test.each([
    "several years",
    "years of experience",
    "someone years from now",
    "5 yearly reviews",
    "5 yearbooks",
    "2.5 years",
    "2,5 years",
    ".5 years",
    "1/2 years",
    "1,000 years",
    "twenty-five years",
    "thirty five years",
    "H2 years",
    "a team of 5 in its first year",
    "5 long years",
    "5 and more",
  ])("reads no number in %j", (quote) => {
    expect(statedYearsOf([quote])).toBeUndefined();
  });

  test("takes the highest of several quotes", () => {
    expect(statedYearsOf(["5 years", "10 years", "7 years"])).toBe(10);
  });
});

test("isYearsAskMet needs a stated number and years that reach it", () => {
  expect(isYearsAskMet(["8 years"], 8)).toBe(true);
  expect(isYearsAskMet(["8 years"], 7)).toBe(false);
  expect(isYearsAskMet(["years"], 30)).toBe(false);
  expect(isYearsAskMet(["0-2 years"], undefined)).toBe(false);
  expect(isYearsAskMet([], 8)).toBe(false);
});
