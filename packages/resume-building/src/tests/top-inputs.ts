// The input of a resume's top, built from a small bank, a read and the bullets
// on the page.
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import type { TopInput } from "../resume-top.ts";
import { bankOf, readOf } from "./small-bank.ts";

type Piece = ResumeBank["summaries"][number];
type Row = TopInput["picked"][number];

export const TITLE = "Senior Frontend Engineer";

export function pieceOf(
  kind: string,
  id: string,
  facts: Partial<Omit<Piece, "kind" | "id">> = {},
): Piece {
  return { kind, id, groups: [], text: `The ${id} line.`, ...facts };
}

// A bullet's row for one ask: on the page and proving it in full, unless said.
export function rowOf(askId: number, facts: Partial<Row> = {}): Row {
  return {
    bulletKey: `bullet-${String(askId)}`,
    entryKey: "a",
    bankBulletId: askId,
    placement: "page",
    position: 1,
    tweaks: [],
    askId,
    match: "full",
    reason: null,
    ...facts,
  };
}

export type Given = {
  readonly pieces: readonly Piece[];
  readonly read?: TopInput["read"];
  readonly rows?: readonly Row[];
  readonly skills?: readonly string[];
  readonly title?: string;
  readonly rules?: TopInput["rules"];
};

export function topInputOf({
  pieces,
  read = readOf(),
  rows = [],
  skills = [],
  title = TITLE,
  rules = technologyRulesOf([]),
}: Given): TopInput {
  const bank = {
    ...bankOf([]),
    summaries: pieces,
    skills: [{ name: "Tools", keywords: skills }],
  };
  return { bank, read, rules, title, picked: rows };
}
