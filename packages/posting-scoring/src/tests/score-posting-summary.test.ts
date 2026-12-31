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

describe("scorePosting, the summary sections", () => {
  const MANY = ["a", "b", "c", "d", "e", "f", "g", "h"];

  async function sectionsOf(summarySections: unknown) {
    const { client } = clientAnswering({ ...ANSWER, summarySections });
    return (await scorePosting(client, INPUT)).summarySections;
  }

  test("returns the two lists as the answer gave them, and no other", async () => {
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
      theJob: MANY,
      payAndBenefits: MANY,
    });

    expect(sections).toEqual({
      theJob: ["a", "b", "c", "d", "e"],
      payAndBenefits: ["a", "b", "c", "d", "e"],
    });
  });

  test("keeps a list exactly at its limit whole", async () => {
    const sections = await sectionsOf({
      theJob: MANY.slice(0, 5),
      payAndBenefits: MANY.slice(0, 5),
    });

    expect(sections.theJob).toHaveLength(5);
    expect(sections.payAndBenefits).toHaveLength(5);
  });

  test("trims items and drops blank ones before it cuts, and keeps an empty list", async () => {
    const sections = await sectionsOf({
      theJob: ["", "", "  a\n", "b", "c", "   ", "d", "e", "f"],
      payAndBenefits: ["  "],
    });

    expect(sections).toEqual({
      theJob: ["a", "b", "c", "d", "e"],
      payAndBenefits: [],
    });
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
