import { describe, expect, test } from "vitest";
import { unbuiltStripOf } from "../unbuilt-resume-strip";

const NO_ANSWER = "The AI did not answer.";

const FAILED = {
  status: "saved",
  resume_state: "failed",
  resume_error: NO_ANSWER,
  has_built_resume: 0,
} as const;

const SKIPPED = {
  ...FAILED,
  resume_state: "over_budget",
  resume_error: null,
} as const;

describe("unbuiltStripOf", () => {
  test("says why the newest build failed, and offers Rebuild", () => {
    expect(unbuiltStripOf(FAILED)).toMatchObject({
      title: "The resume could not be built",
      titleVariant: "status-bad",
      reason: NO_ANSWER,
      buttonText: "Rebuild",
      isBudgetIgnored: false,
    });
  });

  test("says the newest build was skipped, and offers Build anyway", () => {
    expect(unbuiltStripOf(SKIPPED)).toMatchObject({
      title: "Resume skipped",
      titleVariant: "strong-small-body",
      reason: "The model budget is used up for now.",
      buttonText: "Build anyway",
      isBudgetIgnored: true,
    });
  });

  test.each([
    "saved",
    "reviewing",
    "applied",
    "interviewing",
    "offer",
    "accepted",
    "rejected",
    "no_response",
    "withdrawn",
  ] as const)("shows on a card of a job that is %s", (status) => {
    expect(unbuiltStripOf({ ...FAILED, status })).toBeDefined();
    expect(unbuiltStripOf({ ...SKIPPED, status })).toBeDefined();
  });

  test.each([FAILED, SKIPPED])(
    "is left off a dismissed job whose build ended $resume_state",
    (savedJob) => {
      expect(
        unbuiltStripOf({ ...savedJob, status: "dismissed" }),
      ).toBeUndefined();
    },
  );

  test.each([FAILED, SKIPPED])(
    "is left off a job with a built resume and a newer $resume_state build",
    (savedJob) => {
      expect(
        unbuiltStripOf({ ...savedJob, has_built_resume: 1 }),
      ).toBeUndefined();
    },
  );

  test.each(["building", "built", null] as const)(
    "is left off a job whose newest build is %s",
    (state) => {
      expect(
        unbuiltStripOf({ ...FAILED, resume_state: state }),
      ).toBeUndefined();
    },
  );
});
