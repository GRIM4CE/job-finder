import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import type {
  JevRequest,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  AGENCY_MODEL,
  agencyRequestOf,
  askAgencyQuestion,
  isAgencyIndustry,
  OTHER_EMPLOYER_QUESTION,
} from "../agency-check.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const POSTING = { company: "Lumen Staffing", title: "Design Engineer" };
const LISTING = { industry: "Software", description: "Build the editor." };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function stubClient(probability: number) {
  const ask = vi.fn<(request: JevRequest) => Promise<unknown>>(() =>
    Promise.resolve({
      model: AGENCY_MODEL,
      answers: { other_employer: { type: "noul", noul: probability } },
      usage: { input_tokens: 1000, output_tokens: 0 },
    }),
  );
  const client: TypeSafeClient = {
    context: { database, now: NOW, postingId: undefined },
    systemOne: { ask },
  };
  return { client, ask };
}

describe("isAgencyIndustry", () => {
  test.each([
    "Staffing and Recruiting",
    "Staffing / Recruiting",
    "  staffing and recruiting  ",
    "STAFFING / RECRUITING",
    "\tStaffing And Recruiting\n",
  ])("settles %j", (industry) => {
    expect(isAgencyIndustry(industry)).toBe(true);
  });

  test.each([
    "Healthcare staffing",
    "IT Staffing",
    "Staffing and Recruiting, Software Development",
    "Software Development, Staffing / Recruiting",
    "Staffing",
    "Recruiting",
    "",
    undefined,
  ])("does not settle %j", (industry) => {
    expect(isAgencyIndustry(industry)).toBe(false);
  });
});

describe("agencyRequestOf", () => {
  test("puts the company, title, industry and description in the state, with the one question", () => {
    expect(agencyRequestOf(POSTING, LISTING)).toEqual({
      state: {
        company: "Lumen Staffing",
        title: "Design Engineer",
        industry: "Software",
        description: "Build the editor.",
      },
      questions: { other_employer: OTHER_EMPLOYER_QUESTION },
    });
  });

  test.each([undefined, "", "   "])(
    "leaves out an industry that is %j",
    (industry) => {
      const { state } = agencyRequestOf(POSTING, { ...LISTING, industry });

      expect(state).toEqual({
        company: "Lumen Staffing",
        title: "Design Engineer",
        description: "Build the editor.",
      });
    },
  );

  test("words the question as the issue sets it", () => {
    expect(OTHER_EMPLOYER_QUESTION).toEqual({
      type: "noul",
      instructions:
        "Is `company` recruiting for a job at a different business, its client?",
      criteria: {
        true: "The person hired will work for a different business that `company` found candidates for, such as an unnamed client or a company described as 'they'.",
        false:
          "The person hired will work in `company`'s own team, on its own products, stores, or projects, including client projects that its own team delivers.",
      },
    });
  });
});

describe("askAgencyQuestion", () => {
  test("sends the pinned model, the state and the question, for the feature agency_check", async () => {
    const { client, ask } = stubClient(0.95);

    await askAgencyQuestion(client, POSTING, LISTING);

    expect(ask).toHaveBeenCalledWith(
      {
        model: "jev-1.16.0",
        ...agencyRequestOf(POSTING, LISTING),
      },
      { feature: "agency_check" },
    );
  });

  test.each([
    [0.9, true],
    [0.95, true],
    [1, true],
    [0.89, false],
    [0.79, false],
    [0, false],
  ])("a probability of %s gives %s", async (probability, isAgency) => {
    const { client } = stubClient(probability);

    await expect(askAgencyQuestion(client, POSTING, LISTING)).resolves.toBe(
      isAgency,
    );
  });
});
