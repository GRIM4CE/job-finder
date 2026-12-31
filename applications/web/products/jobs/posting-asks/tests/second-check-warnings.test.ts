import type { PostingRead } from "@job-finder/database/deep-read-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";
import { knockoutWarningsOf } from "@job-finder/posting-reading/knockout-warnings";
import { describe, expect, test } from "vitest";
import { asksStateOf } from "../asks-state.ts";
import { cardWarningsOf } from "../card-warnings.ts";

const FACTS = { yearsOfExperience: undefined, degreeAreas: undefined };
const CHECK: KnockoutCheck = { kinds: ["other"], settled: [] };
const READ: PostingRead = {
  latest: {
    id: 1,
    posting_id: 1,
    kind: "arrival",
    state: "done",
    model: "a-model",
    skill_list_version: 1,
    text_hash: "a-hash",
    is_ai_focused: 0,
    knockouts: "[]",
    instructions: "[]",
    last_error: null,
    framework_lead: null,
    job_group: null,
    clean_title: null,
    created_at: "2026-12-11T12:00:00.000Z",
  },
  asks: [],
};

describe("a warning that only the second check found", () => {
  test("is a warning on a card", () => {
    const read = {
      knockouts: [],
      technologies: [],
      check: CHECK,
      isTooShort: false,
    };

    expect(cardWarningsOf(read, FACTS)).toEqual(["Government vetting"]);
  });

  test("is a tag in Required with no line", () => {
    const state = asksStateOf({
      read: READ,
      isWaiting: false,
      description: "An invented posting.",
      conditions: knockoutWarningsOf([], CHECK, FACTS),
    });

    expect(state).toMatchObject({
      rows: [
        {
          label: "Required",
          tags: [{ name: "Government vetting", kind: "warning", lines: [] }],
        },
      ],
    });
  });
});
