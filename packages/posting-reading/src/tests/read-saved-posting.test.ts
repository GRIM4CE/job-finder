import { UnusableAnswerError } from "@job-finder/anthropic-client/ask-claude";
import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { POSTING_READER_MODELS, readPosting } from "../read-posting.ts";
import { readSavedPosting } from "../read-saved-posting.ts";
import { READING_SCHEMA, SAVE_READ_SCHEMA } from "../reading-prompt.ts";
import {
  answerWith,
  ask,
  clientAnswering,
  DESCRIPTION,
} from "./reading-answers.ts";
import { TESTED_PROMPT, TESTED_SAVE_WORDING } from "./tested-wording.ts";

const POSTING = {
  title: "Sr. Product Engineer (Remote)",
  company: "Northwind Labs",
  description: DESCRIPTION,
};
const FACTS = {
  framework_lead: "vue",
  job_group: "product_and_growth",
  clean_title: "Senior Product Engineer",
};
const LAST_SHADY_LINE = "A warning about scams is not a shady request.";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function saveAnswer(overrides: Record<string, unknown> = {}) {
  return answerWith({ ...FACTS, ...overrides });
}

function readSaved(answer: unknown) {
  return readSavedPosting(clientAnswering(database, answer).client, POSTING);
}

describe("readSavedPosting, the call", () => {
  test("asks claude-opus-5-6 at medium effort with 32,000 tokens, the tested prompt with the three more fields, and records the feature deep_read_on_save", async () => {
    const { client, create } = clientAnswering(database, saveAnswer());

    await readSavedPosting(client, POSTING);

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      {
        model: "claude-opus-5-6",
        max_tokens: 32_000,
        system: TESTED_PROMPT.replace(
          `${LAST_SHADY_LINE}\n\nSKILL LIST`,
          `${LAST_SHADY_LINE}\n${TESTED_SAVE_WORDING}\n\nSKILL LIST`,
        ),
        messages: [
          {
            role: "user",
            content: `<posting>\nTitle: Sr. Product Engineer (Remote)\nCompany: Northwind Labs\n\n${DESCRIPTION}\n</posting>`,
          },
        ],
        output_config: {
          effort: "medium",
          format: { type: "json_schema", schema: SAVE_READ_SCHEMA },
        },
      },
      { feature: "deep_read_on_save" },
    );
    expect(create.mock.calls[0][0].system).toContain(
      `${LAST_SHADY_LINE}\n${TESTED_SAVE_WORDING}\n\nSKILL LIST\n`,
    );
    expect(database.prepare("SELECT feature FROM model_call").all()).toEqual([
      { feature: "deep_read_on_save" },
    ]);
  });

  test("leaves the first read's prompt and schema as they were", async () => {
    const { client, create } = clientAnswering(database, answerWith());

    await readPosting(client, POSTING, POSTING_READER_MODELS.haiku);

    const [[params]] = create.mock.calls;
    expect(params.system).toBe(TESTED_PROMPT);
    expect(params.output_config.format.schema).toBe(READING_SCHEMA);
    expect(Object.keys(READING_SCHEMA.properties)).not.toContain("job_group");
  });

  test("has the first read's shape and three required fields more", () => {
    expect(SAVE_READ_SCHEMA).toEqual({
      type: "object",
      properties: {
        ...READING_SCHEMA.properties,
        framework_lead: {
          type: "string",
          enum: ["react", "vue", "both", "neither"],
        },
        job_group: {
          type: "string",
          enum: [
            "senior_frontend",
            "staff_frontend",
            "design_systems_and_platform",
            "full_stack",
            "product_and_growth",
          ],
        },
        clean_title: { type: "string" },
      },
      required: [
        ...READING_SCHEMA.required,
        "framework_lead",
        "job_group",
        "clean_title",
      ],
      additionalProperties: false,
    });
  });
});

describe("readSavedPosting, the answer", () => {
  test("gives the first read's reading and the three facts", async () => {
    const reading = await readSaved(saveAnswer());
    const firstReading = await readPosting(
      clientAnswering(database, answerWith()).client,
      POSTING,
      POSTING_READER_MODELS.haiku,
    );

    expect(reading).toMatchObject(firstReading);
    expect(reading.asks).toHaveLength(1);
    expect(reading).toMatchObject({
      frameworkLead: "vue",
      jobGroup: "product_and_growth",
      cleanTitle: "Senior Product Engineer",
    });
  });

  test.each([
    ["a framework of its own", { framework_lead: "svelte" }],
    ["no framework", { framework_lead: undefined }],
    ["a group of its own", { job_group: "management" }],
    ["no group", { job_group: undefined }],
    ["no title", { clean_title: undefined }],
    ["no ask in the posting", { asks: [ask({ quotes: ["screens in Vue"] })] }],
  ])("throws UnusableAnswerError for %s", async (_name, overrides) => {
    await expect(readSaved(saveAnswer(overrides))).rejects.toThrow(
      UnusableAnswerError,
    );
  });

  test.each([
    ["with brackets", "Senior Engineer (Remote)"],
    ["that is empty", ""],
    ["that is only spaces", "   "],
    ["of 81 characters", "a".repeat(81)],
    ["with a digit", "Engineer 2"],
    ["with a full stop", "Sr. Engineer"],
    ["on two lines", "Senior\nEngineer"],
    ["with a tag", "<b>Engineer</b>"],
  ])("is used, with no clean title, for one %s", async (_name, title) => {
    const reading = await readSaved(saveAnswer({ clean_title: title }));

    expect(reading.cleanTitle).toBeNull();
    expect(reading.asks).toHaveLength(1);
  });

  test.each([
    ["of 80 characters", "a".repeat(80), "a".repeat(80)],
    ["with a hyphen", "Full-Stack Engineer", "Full-Stack Engineer"],
    ["with spaces at its ends", "  Staff Engineer \n", "Staff Engineer"],
  ])("keeps a title %s", async (_name, title, expected) => {
    const reading = await readSaved(saveAnswer({ clean_title: title }));

    expect(reading.cleanTitle).toBe(expected);
  });
});
