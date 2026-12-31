import { describe, expect, test } from "vitest";
import {
  cardResumeLineOf,
  type ResumeTabFacts,
  resumeTabStateOf,
  sheetPhoneOf,
  statusLineOf,
} from "../resume-tab-state";

const CONTENT = { jobs: [], projects: [] };

const BUILDING = {
  state: "building",
  deep_read_id: null,
  created_at: "2026-12-23T09:14:00.000Z",
  last_error: null,
} as const;

const NO_ANSWER = "The AI did not answer.";

const FAILED = {
  ...BUILDING,
  state: "failed",
  last_error: NO_ANSWER,
} as const;

const OVER_BUDGET = { ...BUILDING, state: "over_budget" } as const;

const NOTHING_YET: ResumeTabFacts = {
  built: undefined,
  newest: undefined,
  hasBank: true,
  isSavedBefore: false,
};

function stateOf(facts: Partial<ResumeTabFacts>) {
  return resumeTabStateOf({ ...NOTHING_YET, ...facts }, "UTC");
}

describe("resumeTabStateOf", () => {
  test.each([
    ["the newest build is built", { state: "built" } as const],
    ["a newer build is under way", BUILDING],
    ["a newer build failed", FAILED],
    ["a newer build was skipped", OVER_BUDGET],
  ])("shows the built resume when %s", (_name, newest) => {
    const facts = {
      built: CONTENT,
      newest: { ...BUILDING, ...newest },
      hasBank: false,
    };

    expect(stateOf(facts)).toEqual({ kind: "built", content: CONTENT });
  });

  test.each([
    ["the first of two while the posting is read", null, 1],
    ["the second of two after", 7, 2],
  ])("shows a build under way as %s", (_name, deepReadId, step) => {
    const newest = { ...BUILDING, deep_read_id: deepReadId };

    expect(stateOf({ newest, hasBank: false })).toEqual({
      kind: "building",
      step,
      startedText: "Started at 9:14 AM.",
    });
  });

  test("says when an afternoon build started, in the time zone given", () => {
    const newest = { ...BUILDING, created_at: "2026-12-23T16:05:00.000Z" };

    expect(stateOf({ newest })).toMatchObject({
      startedText: "Started at 4:05 PM.",
    });
  });

  test("says nothing is pulled when there is no bank copy", () => {
    const nothing = { kind: "no-bank", text: "Nothing pulled yet." };

    expect(stateOf({ hasBank: false })).toEqual({
      ...nothing,
      hasCopy: false,
    });
    expect(stateOf({ hasBank: false, isSavedBefore: true })).toEqual({
      ...nothing,
      hasCopy: true,
    });
  });

  test("names a job saved before the app built resumes, with Copy", () => {
    expect(stateOf({ isSavedBefore: true })).toEqual({
      kind: "saved-before",
      text: "You saved this job before the app built resumes.",
      hasCopy: true,
    });
  });

  test("has no resume yet for a job that has no build, without Copy", () => {
    expect(stateOf({})).toEqual({
      kind: "none",
      text: "No resume yet.",
      hasCopy: false,
    });
  });

  test("says why the newest build failed, and offers Rebuild", () => {
    expect(stateOf({ newest: FAILED, isSavedBefore: true })).toEqual({
      kind: "failed",
      title: "The resume could not be built",
      titleVariant: "status-bad",
      reason: NO_ANSWER,
      buttonText: "Rebuild",
      isBudgetIgnored: false,
    });
  });

  test("says the newest build was skipped, and offers Build anyway", () => {
    expect(stateOf({ newest: OVER_BUDGET })).toEqual({
      kind: "over_budget",
      title: "Resume skipped",
      titleVariant: "strong-small-body",
      reason: "The model budget is used up for now.",
      buttonText: "Build anyway",
      isBudgetIgnored: true,
    });
  });

  test.each([FAILED, OVER_BUDGET])(
    "says nothing is pulled before a build that ended $state",
    (newest) => {
      expect(stateOf({ newest, hasBank: false })).toMatchObject({
        kind: "no-bank",
      });
    },
  );
});

describe("statusLineOf", () => {
  test.each([
    ["building", "Building the resume."],
    ["built", "The resume is built."],
    ["no-bank", ""],
    ["saved-before", ""],
    ["none", ""],
    ["failed", "The resume could not be built."],
    ["over_budget", "Resume skipped."],
  ] as const)("says of a tab that is %s: %s", (kind, words) => {
    expect(statusLineOf(kind)).toBe(words);
  });
});

describe("cardResumeLineOf", () => {
  test("says a resume is being built only while the newest build is", () => {
    expect(cardResumeLineOf("building")).toBe("Building the resume.");
  });

  test.each(["built", "failed", "over_budget", null] as const)(
    "says nothing when the newest build is %s",
    (state) => {
      expect(cardResumeLineOf(state)).toBeUndefined();
    },
  );
});

describe("sheetPhoneOf", () => {
  const BUILT_WITH = "(555) 010-0142";
  const SAVED_SINCE = "(555) 010-0199";

  test.each([
    [
      "the number its PDF drew, whatever is saved now",
      2,
      BUILT_WITH,
      BUILT_WITH,
    ],
    ["no number where its PDF drew none", 2, null, undefined],
    ["the number saved now with no PDF", null, null, SAVED_SINCE],
  ])("gives %s", (_case, pageCount, phone, shown) => {
    const built = { page_count: pageCount, phone };

    expect(sheetPhoneOf(built, SAVED_SINCE)).toBe(shown);
  });

  test.each([
    ["the number it was sent with", SAVED_SINCE, SAVED_SINCE],
    ["no number where it was sent with none", null, undefined],
  ])("gives a sent resume %s, whatever its own is", (_case, phone, shown) => {
    const built = { page_count: 2, phone: BUILT_WITH };

    expect(sheetPhoneOf(built, BUILT_WITH, { phone })).toBe(shown);
  });
});
