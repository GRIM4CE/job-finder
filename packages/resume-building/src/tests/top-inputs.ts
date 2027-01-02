// The input of a resume's top, built from a small bank, a read and the bullets
// on the page, and the pieces the tests of a top share.
import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import { type TopInput, topOf } from "../resume-top.ts";
import { bankOf, jobOf, readOf } from "./small-bank.ts";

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
  // One job's, where the top reads their tags.
  readonly bullets?: readonly ResumeBullet[];
  readonly skills?: readonly string[];
  readonly title?: string;
  readonly rules?: TopInput["rules"];
};

export function topInputOf({
  pieces,
  read = readOf(),
  rows = [],
  bullets = [],
  skills = [],
  title = TITLE,
  rules = technologyRulesOf([]),
}: Given): TopInput {
  const bank = {
    ...bankOf(bullets.length === 0 ? [] : [jobOf("a", bullets)]),
    summaries: pieces,
    skills: [{ name: "Tools", keywords: skills }],
  };
  return { bank, read, rules, title, picked: rows };
}

export const topFor = (given: Given) => topOf(topInputOf(given));

export const INTRO = pieceOf("intro", "intro", {
  text: "{title} with 12 years of shipping web products, lately in {technologies}.",
});
export const SKILLS = ["Vue.js", "GraphQL", "TypeScript", "React", "Figma"];
export const startOf = (technologies: string) =>
  `${TITLE} with 12 years of shipping web products, lately in ${technologies}.`;

export const fitOf = (
  id: string,
  asks: readonly string[],
  facts: Parameters<typeof pieceOf>[2] = {},
) => pieceOf("fit", id, { asks, ...facts });

export const proofOf = (
  id: string,
  bulletIds: readonly string[],
  facts: Parameters<typeof pieceOf>[2] = {},
) => pieceOf("proof", id, { bulletIds, ...facts });

// A row of the page for the bullet of that name.
export const onPageOf = (
  bulletKey: string,
  askId: number,
  facts: Parameters<typeof rowOf>[1] = {},
) => rowOf(askId, { bulletKey, ...facts });
