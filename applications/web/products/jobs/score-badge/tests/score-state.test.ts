import { describe, expect, test } from "vitest";
import { cardDescriptionOf, cardScoreOf } from "../score-state.ts";

const NO_SCORE = {
  can_do: null,
  want_it: null,
  worth_applying: null,
  score_task_status: null,
  has_profile: 1,
} as const;

describe("cardScoreOf", () => {
  test("gives the three numbers when a score exists, before anything else", () => {
    expect(
      cardScoreOf({
        ...NO_SCORE,
        can_do: 91,
        want_it: 86,
        worth_applying: 88,
        has_profile: 0,
        score_task_status: "failed",
      }),
    ).toEqual({ kind: "scored", canDo: 91, wantIt: 86, worthApplying: 88 });
  });

  test("keeps a score of 0", () => {
    expect(
      cardScoreOf({ ...NO_SCORE, can_do: 0, want_it: 0, worth_applying: 0 }),
    ).toEqual({ kind: "scored", canDo: 0, wantIt: 0, worthApplying: 0 });
  });

  test("waits with the note to save a profile when none exists, ahead of any task", () => {
    expect(
      cardScoreOf({ ...NO_SCORE, has_profile: 0, score_task_status: "done" }),
    ).toEqual({ kind: "waiting", note: "Save a profile to score this job." });
  });

  test("waits with no note while the newest task is queued or running", () => {
    for (const status of ["queued", "running"] as const) {
      expect(cardScoreOf({ ...NO_SCORE, score_task_status: status })).toEqual({
        kind: "waiting",
        note: undefined,
      });
    }
  });

  test("is not scored, with its reason, when the newest task failed", () => {
    expect(cardScoreOf({ ...NO_SCORE, score_task_status: "failed" })).toEqual({
      kind: "not-scored",
      reason: "The score could not be made.",
    });
  });

  test("is not scored, skipped over the budget, when the newest task is done and left no score", () => {
    expect(cardScoreOf({ ...NO_SCORE, score_task_status: "done" })).toEqual({
      kind: "not-scored",
      reason: "Skipped: over the model budget.",
    });
  });

  test("is not scored, with no reason, when it has no task", () => {
    expect(cardScoreOf(NO_SCORE)).toEqual({
      kind: "not-scored",
      reason: undefined,
    });
  });
});

describe("cardDescriptionOf", () => {
  const SCORED = {
    summary: "Own the editor.",
    tech_tags: ["TypeScript", "React"],
    posting_read: undefined,
  } as const;

  test("gives the summary and no tags, whatever tags the score has", () => {
    expect(cardDescriptionOf(SCORED)).toStrictEqual({
      summary: "Own the editor.",
    });
  });

  test("gives no summary and no tags for a score that has none, or no score", () => {
    expect(cardDescriptionOf({ ...SCORED, summary: null })).toStrictEqual({
      summary: undefined,
    });
  });

  test("gives the line in place of the summary and no tags for a posting with too little text, though the score has both", () => {
    expect(
      cardDescriptionOf({
        ...SCORED,
        posting_read: {
          knockouts: [],
          technologies: [],
          check: undefined,
          isTooShort: true,
        },
      }),
    ).toStrictEqual({
      summary: "Too little text to trust the score.",
      isTooShort: true,
    });
  });

  test("treats a blank summary as none", () => {
    expect(cardDescriptionOf({ ...SCORED, summary: "  " })).toStrictEqual({
      summary: undefined,
    });
  });
});
