// The input of a job's description, built from a small bank and a read.
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import type { SummaryInput } from "../summary-lines.ts";
import { bankOf, type bulletOf, jobOf, readOf } from "./small-bank.ts";

export type Line = ResumeBank["summaries"][number];

export const TITLE = "Senior Frontend Engineer";

export function lineOf(
  kind: string,
  id: string,
  facts: Partial<Omit<Line, "kind" | "id">> = {},
): Line {
  return { kind, id, groups: [], text: `The ${id} line.`, ...facts };
}

export type Given = {
  readonly lines: readonly Line[];
  readonly read?: SummaryInput["read"];
  readonly bullets?: readonly ReturnType<typeof bulletOf>[];
  readonly skills?: readonly string[];
};

export function inputOf({
  lines,
  read = readOf(),
  bullets = [],
  skills = [],
}: Given): SummaryInput {
  const bank = {
    ...bankOf([jobOf("a", bullets)]),
    summaries: lines,
    skills: [{ name: "Tools", keywords: skills }],
  };
  return { bank, read, rules: technologyRulesOf([]), title: TITLE };
}
