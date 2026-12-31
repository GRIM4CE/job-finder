import { describe, expect, test } from "vitest";
import { READING_SCHEMA, SYSTEM_PROMPT } from "../reading-prompt.ts";
import { SKILL_LIST } from "../skill-list.ts";
import { TESTED_PROMPT } from "./tested-wording.ts";

const TEXT = { type: "string" };
const TEXT_LIST = { type: "array", items: TEXT };

describe("the reading prompt", () => {
  test("is the tested wording, word for word", () => {
    expect(SYSTEM_PROMPT).toBe(TESTED_PROMPT);
  });

  test("has a schema whose objects list every field as required and take no other", () => {
    expect(READING_SCHEMA).toEqual({
      type: "object",
      properties: {
        asks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: TEXT,
              label: {
                type: "string",
                enum: ["required", "preferred", "mentioned"],
              },
              type: {
                type: "string",
                enum: ["technology", "experience", "people"],
              },
              quotes: TEXT_LIST,
              skill: {
                type: "string",
                enum: [
                  ...SKILL_LIST.map((skill) => skill.name),
                  "other",
                  "technology",
                ],
              },
            },
            required: ["name", "label", "type", "quotes", "skill"],
            additionalProperties: false,
          },
        },
        knockouts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["years", "degree", "other"] },
              requirement: TEXT,
              years: { type: "integer" },
              quote: TEXT,
            },
            required: ["kind", "requirement", "years", "quote"],
            additionalProperties: false,
          },
        },
        cares_about_ai: { type: "boolean" },
        apply_directions: TEXT_LIST,
        shady_requests: TEXT_LIST,
      },
      required: [
        "asks",
        "knockouts",
        "cares_about_ai",
        "apply_directions",
        "shady_requests",
      ],
      additionalProperties: false,
    });
  });
});
