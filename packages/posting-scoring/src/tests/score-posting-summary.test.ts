import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { UnusableAnswerError } from "@job-finder/anthropic-client/ask-claude";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { scorePosting } from "../score-posting.ts";
import {
  ANSWER,
  answeringClient,
  FULL_DETAILS,
  FULL_HOME,
  FULL_PROFILE,
  POSTING,
} from "./score-posting-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function clientAnswering(answer: unknown) {
  return answeringClient(database, answer);
}

const INPUT = {
  posting: POSTING,
  details: FULL_DETAILS,
  profile: FULL_PROFILE,
  home: FULL_HOME,
  bank: undefined,
  read: undefined,
  isCached: false,
};

describe("scorePosting, the summary", () => {
  test("returns the summary trimmed and keeps a long one whole", async () => {
    const long = `${"Build the editor. ".repeat(30)}End.`;

    const trimmed = await scorePosting(
      clientAnswering({ ...ANSWER, summary: "  Build the editor.\n" }).client,
      INPUT,
    );
    const whole = await scorePosting(
      clientAnswering({ ...ANSWER, summary: long }).client,
      INPUT,
    );

    expect(trimmed.summary).toBe("Build the editor.");
    expect(whole.summary).toBe(long);
  });

  test.each([
    ["empty", ""],
    ["blank", "  \n"],
    ["missing", undefined],
    ["not text", 7],
  ])(
    "throws UnusableAnswerError for a summary that is %s",
    async (_name, summary) => {
      const { client } = clientAnswering({ ...ANSWER, summary });

      await expect(scorePosting(client, INPUT)).rejects.toBeInstanceOf(
        UnusableAnswerError,
      );
    },
  );

  test("returns no tags, even when the answer holds some", async () => {
    const { client } = clientAnswering({ ...ANSWER, techTags: ["TypeScript"] });

    const score = await scorePosting(client, INPUT);

    expect(score).not.toHaveProperty("techTags");
  });
});

const COMPANY_LABEL_LINE = `- companyLabel: two to four words, 40 characters at most, naming what the company makes, sells or does, such as "Payroll software", "Technology consulting" or "Hospital network". Go by what the company sells, or by what this team builds when the posting says so. It is not the job, not a slogan and not the company's name. When a recruiter or agency lists the job for another company, label that company. When the posting does not say what the company does, give null.`;

describe("scorePosting, the company label", () => {
  const FORTY = "Scheduling software for regional clinics";

  async function labelOf(companyLabel: unknown) {
    const { client } = clientAnswering({ ...ANSWER, companyLabel });
    return (await scorePosting(client, INPUT)).companyLabel;
  }

  test("asks for the label right after the summary, in these words, and requires it as text or null", async () => {
    const { client, create } = clientAnswering(ANSWER);

    await scorePosting(client, INPUT);

    const [params] = create.mock.calls[0];
    const lines = String(params.system).split("\n");
    const summaryAt = lines.findIndex((line) => line.startsWith("- summary:"));
    expect(summaryAt).toBeGreaterThanOrEqual(0);
    expect(lines[summaryAt + 1]).toBe(COMPANY_LABEL_LINE);
    const schema = params.output_config?.format?.schema as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(schema.required).toContain("companyLabel");
    expect(schema.properties.companyLabel).toEqual({
      anyOf: [
        {
          type: "string",
          description:
            "Two to four words on what the company makes, sells or does.",
        },
        { type: "null" },
      ],
    });
  });

  test("keeps the label trimmed, and one of exactly 40 characters", async () => {
    expect(await labelOf("  Payroll software\n")).toBe("Payroll software");
    expect(FORTY).toHaveLength(40);
    expect(await labelOf(FORTY)).toBe(FORTY);
    expect(await labelOf(` ${FORTY} `)).toBe(FORTY);
  });

  test.each([
    ["null", null],
    ["missing", undefined],
    ["not text", 7],
    ["empty", ""],
    ["blank", "  \n"],
    ["41 characters long", `${FORTY}s`],
  ])(
    "gives no label, and still the score, for one that is %s",
    async (_name, companyLabel) => {
      const { client } = clientAnswering({ ...ANSWER, companyLabel });

      const score = await scorePosting(client, INPUT);

      expect(score.companyLabel).toBeUndefined();
      expect(score.worthApplying).toBe(ANSWER.worthApplying);
    },
  );
});

describe("scorePosting, the summary sections", () => {
  const MANY = ["a", "b", "c", "d", "e", "f", "g", "h"];

  async function sectionsOf(summarySections: unknown) {
    const { client } = clientAnswering({ ...ANSWER, summarySections });
    return (await scorePosting(client, INPUT)).summarySections;
  }

  test("returns the three lists as the answer gave them, and no other", async () => {
    expect(
      await sectionsOf({
        ...ANSWER.summarySections,
        whatTheyNeed: ["TypeScript"],
        niceToHave: [],
      }),
    ).toEqual(ANSWER.summarySections);
  });

  test("cuts lists over their limits to 5 and 5 items, in order, and never fails", async () => {
    const sections = await sectionsOf({
      theCompany: [],
      theJob: MANY,
      payAndBenefits: MANY,
    });

    expect(sections).toEqual({
      theCompany: [],
      theJob: ["a", "b", "c", "d", "e"],
      payAndBenefits: ["a", "b", "c", "d", "e"],
    });
  });

  test("keeps a list exactly at its limit whole", async () => {
    const sections = await sectionsOf({
      theCompany: [],
      theJob: MANY.slice(0, 5),
      payAndBenefits: MANY.slice(0, 5),
    });

    expect(sections.theJob).toHaveLength(5);
    expect(sections.payAndBenefits).toHaveLength(5);
  });

  test("trims items and drops blank ones before it cuts, and keeps an empty list", async () => {
    const sections = await sectionsOf({
      theCompany: [],
      theJob: ["", "", "  a\n", "b", "c", "   ", "d", "e", "f"],
      payAndBenefits: ["  "],
    });

    expect(sections).toEqual({
      theCompany: [],
      theJob: ["a", "b", "c", "d", "e"],
      payAndBenefits: [],
    });
  });

  test("trims the company lines and drops blank ones before it cuts them to three", async () => {
    const sections = await sectionsOf({
      ...ANSWER.summarySections,
      theCompany: ["", "  a\n", "   ", "b", "c", "d"],
    });

    expect(sections.theCompany).toEqual(["a", "b", "c"]);
  });

  test("keeps an empty company list as an empty list", async () => {
    const sections = await sectionsOf({
      ...ANSWER.summarySections,
      theCompany: [],
    });

    expect(sections.theCompany).toEqual([]);
  });

  test("keeps markup in an item as the text it is", async () => {
    const sections = await sectionsOf({
      ...ANSWER.summarySections,
      theJob: ['<b>Bold</b> <a href="https://example.com">link</a>'],
    });

    expect(sections.theJob).toEqual([
      '<b>Bold</b> <a href="https://example.com">link</a>',
    ]);
  });

  test.each([
    ["missing", undefined],
    ["null", null],
    ["a list", []],
    ["text", "The job"],
    ["a list missing", { ...ANSWER.summarySections, theJob: undefined }],
    [
      "another list missing",
      { ...ANSWER.summarySections, payAndBenefits: undefined },
    ],
    [
      "a list that is text",
      { ...ANSWER.summarySections, payAndBenefits: "None" },
    ],
    ["a list with a number", { ...ANSWER.summarySections, theJob: ["a", 7] }],
    ["a list with null", { ...ANSWER.summarySections, payAndBenefits: [null] }],
    [
      "without the company list",
      { ...ANSWER.summarySections, theCompany: undefined },
    ],
    [
      "with a company list that is null",
      { ...ANSWER.summarySections, theCompany: null },
    ],
    [
      "with a company list that is text",
      { ...ANSWER.summarySections, theCompany: "None" },
    ],
    [
      "with a number in the company list",
      { ...ANSWER.summarySections, theCompany: ["a", 7] },
    ],
  ])(
    "throws UnusableAnswerError for summary sections that are %s",
    async (_name, summarySections) => {
      const { client } = clientAnswering({ ...ANSWER, summarySections });

      await expect(scorePosting(client, INPUT)).rejects.toBeInstanceOf(
        UnusableAnswerError,
      );
    },
  );
});
