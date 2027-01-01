import { describe, expect, test } from "vitest";
import { shownSummarySections } from "../summary-sections";

const COMPANY = ["Tide tables for small ports", "About 40 people"];
const JOB = ["Build the editor."];
const PAY = ["$120,000 to $150,000 a year", "Health insurance"];

describe("shownSummarySections", () => {
  test("gives The company, The job and Pay and benefits, in that order", () => {
    expect(
      shownSummarySections({
        theCompany: COMPANY,
        theJob: JOB,
        payAndBenefits: PAY,
      }),
    ).toEqual([
      { heading: "The company", items: COMPANY },
      { heading: "The job", items: JOB },
      { heading: "Pay and benefits", items: PAY },
    ]);
  });

  test.each([
    ["is missing", {}],
    ["is an empty list", { theCompany: [] }],
  ])("leaves out The company when the field %s", (_name, company) => {
    expect(
      shownSummarySections({
        ...company,
        theJob: JOB,
        payAndBenefits: PAY,
      }),
    ).toEqual([
      { heading: "The job", items: JOB },
      { heading: "Pay and benefits", items: PAY },
    ]);
  });

  test("still gives The job and Pay and benefits when they have no items", () => {
    expect(shownSummarySections({ theJob: [], payAndBenefits: [] })).toEqual([
      { heading: "The job", items: [] },
      { heading: "Pay and benefits", items: [] },
    ]);
  });
});
