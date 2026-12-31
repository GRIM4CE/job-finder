import { describe, expect, test } from "vitest";

import { isDegreeAskMet } from "../knockout-warnings.ts";

describe("where the posting accepts equivalent experience", () => {
  const withYears = (yearsOfExperience: number | undefined) => ({
    degreeAreas: ["Design"],
    yearsOfExperience,
  });

  test.each([
    "Bachelor's degree in Nursing, a related field, or equivalent practical experience.",
    "Degree in Nursing (or equivalent professional experience)",
    "Bachelor's degree in Nursing or equivalent work/military experience",
    "Equivalent experience or a Bachelor's degree in Nursing",
    "Degree in Nursing, or an equivalent combination of education and professional experience",
    "Degree in Nursing or equivalent combination of education, training, and experience",
    "Degree in Nursing or equivalent combination of relevant education and experience",
    "Degree in Science and Nursing or equivalent experience",
    "Degree in Nursing or equivalent education/experience",
    "Degree in Nursing or equivalent work or military experience",
    "Degree in Software Engineering or equivalent software engineering experience",
    "Degree in Nursing and 5 years of experience, or an equivalent combination of education and experience",
    "Degree in Nursing with 3 years of experience, or equivalent practical experience",
    "Degree in Nursing and 5+ years of professional experience or equivalent work experience",
    "Degree in Nursing with a focus on children, or equivalent experience",
    "5 years of experience and a degree in Nursing, or equivalent experience",
    "Requires either equivalent practical experience or a Bachelor's degree in Nursing",
  ])("is met by four years and not by three for %j", (quote) => {
    expect(isDegreeAskMet([quote], withYears(4))).toBe(true);
    expect(isDegreeAskMet([quote], withYears(3))).toBe(false);
    expect(isDegreeAskMet([quote], withYears(undefined))).toBe(false);
  });

  test.each([
    "Bachelor's degree in Nursing",
    "Bachelor's degree in Nursing or equivalent",
    "Bachelor's degree in Nursing or equivalent degree",
    "Bachelor's degree in Nursing or equivalent and 5+ years of experience",
    "Bachelor's degree in Nursing or equivalent, with work experience",
    "Bachelor's degree in Nursing and equivalent experience",
    "Bachelor's degree in Nursing & equivalent experience",
    "Bachelor's degree in Nursing as well as equivalent experience",
    "Bachelor's degree in Nursing and 5+ years of equivalent experience",
    "Bachelor's degree in Nursing, 5+ years equivalent experience",
    "Degree in Nursing or a related field and equivalent experience",
    "Degree in Nursing and relevant or equivalent experience",
    "Equivalent experience and a Bachelor's degree in Nursing",
    "Degree in Nursing and equivalent experience or certification",
    "Degree in Nursing plus equivalent work experience or training",
    "Degree in Nursing and 5+ years of equivalent experience or more",
    "BS in Nursing and 8 years of equivalent experience or MS degree and 6 years of experience",
    "Degree in Nursing or higher in addition to equivalent experience",
    "Bachelor's degree in Nursing and 5 years of experience",
    "Degree in Nursing or an equivalent combination of education and training, plus 5 years of experience",
    "Degree in Nursing or an equivalent combination of coursework and certifications and 5+ years of professional experience",
    "Degree in Nursing or equivalent combination of education and training and five years of experience",
    "Degree in Nursing or the equivalent of a four-year degree, and 5+ years of experience",
    "Degree in Nursing or equivalent - five years of experience",
    "Degree in Nursing or Science alongside equivalent experience",
    "Degree in Nursing and 5+ years of professional or equivalent experience",
    "Degree in Nursing and 5 years of patient care or equivalent experience",
    "Degree in Nursing with 3 years of work or equivalent experience",
    "Degree in Nursing and experience in a hospital or equivalent experience",
    "Degree in Nursing, plus internship or equivalent experience",
    "Degree in Nursing with in-house or equivalent experience",
    "Degree in Nursing and strong portfolio or equivalent experience",
  ])("is not met by years for %j", (quote) => {
    expect(isDegreeAskMet([quote], withYears(20))).toBe(false);
  });

  test("is met by four years and not by three with no degree in the bank", () => {
    const quotes = ["Bachelor's degree or equivalent experience"];
    const isMet = (yearsOfExperience: number) =>
      isDegreeAskMet(quotes, { degreeAreas: undefined, yearsOfExperience });

    expect(isMet(4)).toBe(true);
    expect(isMet(3)).toBe(false);
  });

  test("still needs the other quotes that name a degree to fit", () => {
    const quotes = ["Degree or equivalent experience", "Degree in Nursing"];

    expect(isDegreeAskMet(quotes, withYears(20))).toBe(false);
  });
});
