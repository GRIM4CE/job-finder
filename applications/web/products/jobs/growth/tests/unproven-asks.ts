// Unproven asks as the database returns them, for the tests of what Growth
// makes of them.
import type { UnprovenAsk } from "@job-finder/database/growth-queries";
import type { BuiltResumeBullet } from "@job-finder/database/resume-queries";
import { rowOf } from "../../resume-tab/tests/built-resume.ts";

// Each resume is of its own job, with the same number. One made with no askId
// takes the next, and its place in the read is that number too.
let asked = 0;

export function unprovenOf(
  name: string,
  resumeId: number,
  facts: Partial<UnprovenAsk> = {},
): UnprovenAsk {
  asked += 1;
  return {
    askId: asked,
    label: "required",
    kind: "technology",
    name,
    position: asked,
    quotes: "[]",
    postingId: resumeId,
    title: `Title ${String(resumeId)}`,
    company: `Company ${String(resumeId)}`,
    resumeId,
    builtAt: "2026-12-01T00:00:00.000Z",
    bankVersionId: 1,
    content: { jobs: [], projects: [] },
    description: "",
    closest: undefined,
    ...facts,
  };
}

export const onPage = (words: string): UnprovenAsk["closest"] => ({
  placement: "page",
  words,
});

export const leftOff = (
  match: "soft" | "touches",
  facts: Partial<BuiltResumeBullet> = {},
): UnprovenAsk["closest"] => ({
  placement: "missed",
  row: rowOf(1, "missed", 1, { match, ...facts }),
});
