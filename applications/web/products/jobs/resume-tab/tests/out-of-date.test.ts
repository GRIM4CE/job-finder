import { createHash } from "node:crypto";
import { APPLIED_TO_STATUSES } from "@job-finder/database/saved-job-statuses";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import {
  buildFingerprintOf,
  PICKING_RULES_VERSION,
} from "@job-finder/resume-building/build-fingerprint";
import { describe, expect, test } from "vitest";
import {
  isRebuildOffered,
  isResumeOutOfDate,
  type TrueNow,
} from "../out-of-date";
import { resumeTabStateOf } from "../resume-tab-state";

const PHONE = "(555) 010-0142";
const PAIR = {
  technology: "React",
  countsFor: "Vue",
  strength: "close",
  isBothWays: false,
} as const;
const SWAP = { term: "K8s", equalTerm: "Kubernetes" };
const RULES: TechnologyRules = { pairs: [PAIR], swaps: [] };

const BUILT = {
  page_count: 2,
  bank_version_id: 4,
  built_from: buildFingerprintOf(RULES),
  phone: PHONE,
};
const NOW: TrueNow = {
  bankVersionId: 4,
  fingerprint: buildFingerprintOf(RULES),
  phone: PHONE,
};

const fingerprintNow = (rules: TechnologyRules) => ({
  ...NOW,
  fingerprint: buildFingerprintOf(rules),
});

// The fingerprint of no pairs and no swaps at a version of the picking.
const emptyFingerprintAt = (version: number) =>
  createHash("sha256")
    .update(JSON.stringify([version, [], []]))
    .digest("hex");

describe("a resume is out of date", () => {
  test.each([
    [
      "no PDF",
      { ...BUILT, page_count: null, phone: null },
      { ...NOW, phone: undefined },
    ],
    ["an older bank copy", BUILT, { ...NOW, bankVersionId: 5 }],
    [
      "a pair added",
      BUILT,
      fingerprintNow({
        ...RULES,
        pairs: [PAIR, { ...PAIR, countsFor: "Svelte" }],
      }),
    ],
    ["a pair removed", BUILT, fingerprintNow({ ...RULES, pairs: [] })],
    ["a swap added", BUILT, fingerprintNow({ ...RULES, swaps: [SWAP] })],
    ["another phone number", BUILT, { ...NOW, phone: "(555) 010-0199" }],
    ["a number removed", BUILT, { ...NOW, phone: undefined }],
    ["a number added", { ...BUILT, phone: null }, NOW],
    ["no fingerprint", { ...BUILT, built_from: null }, NOW],
  ] as const)("with %s", (_case, built, now) => {
    expect(isResumeOutOfDate(built, now)).toBe(true);
  });

  test("with a fingerprint from another version of the picking rules", () => {
    const now = fingerprintNow({ pairs: [], swaps: [] });
    const builtAt = (version: number) => ({
      ...BUILT,
      built_from: emptyFingerprintAt(version),
    });

    expect(isResumeOutOfDate(builtAt(PICKING_RULES_VERSION), now)).toBe(false);
    expect(isResumeOutOfDate(builtAt(PICKING_RULES_VERSION + 1), now)).toBe(
      true,
    );
  });
});

describe("a resume is not out of date", () => {
  test.each([
    ["nothing changed", BUILT, NOW],
    [
      "no number then and none now",
      { ...BUILT, phone: null },
      { ...NOW, phone: undefined },
    ],
  ])("when %s", (_case, built, now) => {
    expect(isResumeOutOfDate(built, now)).toBe(false);
  });
});

// An older bank copy and no PDF, as a sent resume or a job's newest can be.
const OUT_OF_DATE = [
  ["an older bank copy", BUILT, { ...NOW, bankVersionId: 5 }],
  ["no PDF", { ...BUILT, page_count: null, phone: null }, NOW],
] as const;

describe("the Rebuild line of a saved job", () => {
  test.each(["saved", "reviewing", "dismissed"] as const)(
    "is offered while it is %s and its resume is out of date",
    (status) => {
      for (const [, built, now] of OUT_OF_DATE) {
        expect(isRebuildOffered(status, built, now)).toBe(true);
      }
      expect(isRebuildOffered(status, BUILT, NOW)).toBe(false);
    },
  );

  test.each(APPLIED_TO_STATUSES)(
    "is never offered while it is %s",
    (status) => {
      for (const [, built, now] of OUT_OF_DATE) {
        expect(isRebuildOffered(status, built, now)).toBe(false);
      }
    },
  );

  test("leaves Rebuild in the message of an applied job's failed build", () => {
    const newest = {
      state: "failed",
      deep_read_id: null,
      created_at: "2026-12-23T09:14:00.000Z",
      last_error: "The AI did not answer.",
    } as const;
    const facts = {
      built: undefined,
      newest,
      hasBank: true,
      isSavedBefore: false,
    };

    expect(resumeTabStateOf(facts, "UTC")).toMatchObject({
      kind: "failed",
      buttonText: "Rebuild",
    });
  });
});
