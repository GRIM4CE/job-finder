import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { findJobDetails } from "../job-details-queries.ts";
import {
  insertScore,
  type NewScore,
  parseSummarySections,
} from "../score-queries.ts";
import { SAVED_AT, saveNew } from "./saved-job-state.ts";

const SECTIONS = {
  theJob: ["Build the editor."],
  payAndBenefits: ["$120,000 to $150,000 a year"],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(): number {
  return insertProfileVersion(database, {
    body: "Builds web products.",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  }).id;
}

function score(postingId: number, change: Partial<NewScore> = {}): void {
  insertScore(database, {
    postingId,
    profileVersionId: addProfile(),
    canDo: 70,
    wantIt: 71,
    worthApplying: 72,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: SAVED_AT,
    ...change,
  });
}

describe("findJobDetails, the summary sections", () => {
  test("returns the sections of the latest score, parsed", () => {
    const { posting_id: postingId } = saveNew(database, "sections");
    score(postingId);
    score(postingId, { summarySections: SECTIONS });

    expect(findJobDetails(database, postingId)?.summary_sections).toEqual(
      SECTIONS,
    );
  });

  test("gives undefined for no score, a score with none, text that is not JSON and an object with a list missing", () => {
    const { posting_id: postingId } = saveNew(database, "no-sections");
    const sectionsOf = () =>
      findJobDetails(database, postingId)?.summary_sections;
    expect(sectionsOf()).toBeUndefined();

    score(postingId);
    expect(sectionsOf()).toBeUndefined();

    for (const bad of [
      "not json",
      JSON.stringify({ ...SECTIONS, payAndBenefits: undefined }),
    ]) {
      database.prepare("UPDATE score SET summary_sections = ?").run(bad);
      expect(sectionsOf()).toBeUndefined();
    }
  });

  test("gives the job and the pay and benefits of an old row with four lists", () => {
    const { posting_id: postingId } = saveNew(database, "old-row");
    score(postingId);
    database.prepare("UPDATE score SET summary_sections = ?").run(
      JSON.stringify({
        ...SECTIONS,
        whatTheyNeed: ["TypeScript"],
        niceToHave: [],
      }),
    );

    expect(findJobDetails(database, postingId)?.summary_sections).toEqual(
      SECTIONS,
    );
  });
});

describe("parseSummarySections, the company lines", () => {
  const LINES = ["Tide tables for small ports", "About 40 people"];
  const parsed = (value: unknown) =>
    parseSummarySections(JSON.stringify(value));

  test("returns theCompany when the stored value has it as a list of text, an empty one too", () => {
    expect(parsed({ theCompany: LINES, ...SECTIONS })).toStrictEqual({
      theCompany: LINES,
      ...SECTIONS,
    });
    expect(parsed({ theCompany: [], ...SECTIONS })).toStrictEqual({
      theCompany: [],
      ...SECTIONS,
    });
  });

  test("returns the other two lists without it from a value stored before it", () => {
    expect(parsed(SECTIONS)).toStrictEqual(SECTIONS);
  });

  test.each([
    ["null", null],
    ["text", "Tide tables"],
    ["a number", 7],
    ["an object", { line: "Tide tables" }],
    ["a list with a number", ["Tide tables", 7]],
  ])(
    "returns the other two lists without it when it is stored as %s",
    (_name, theCompany) => {
      expect(parsed({ theCompany, ...SECTIONS })).toStrictEqual(SECTIONS);
    },
  );
});
