// The asks of many postings, grouped into the skills they ask for. No database.
import type { PostingAsk } from "@job-finder/database/posting-ask-queries";
import { shownNameOf } from "./ask-name.ts";
import { joinedNameOf, type TermSwap } from "./technology-match.ts";

export type AskedSkillGroup = "work" | "people" | "technology" | "background";

export type AskedSkill = {
  // The kind, a colon and the grouped name, such as "technology:react".
  readonly key: string;
  readonly kind: "technology" | "skill";
  // As a screen writes it.
  readonly name: string;
  readonly group: AskedSkillGroup;
  readonly asks: readonly PostingAsk[];
};

// Names of the skill list that say what a person has, not what they do.
const BACKGROUND_NAMES: ReadonlySet<string> = new Set([
  "professional experience",
  "domain experience",
  "degree or education",
  "portfolio or work samples",
  "computer science fundamentals",
  "startup experience",
]);

function skillKindOf({ kind }: PostingAsk): AskedSkill["kind"] {
  return kind === "technology" ? "technology" : "skill";
}

function keyOf(ask: PostingAsk, swaps: readonly TermSwap[]): string {
  const kind = skillKindOf(ask);
  const name = kind === "technology" ? joinedNameOf(ask.name, swaps) : ask.name;
  return `${kind}:${name}`;
}

function highestPostingIdOf(asks: readonly PostingAsk[]): number {
  return Math.max(...asks.map(({ postingId }) => postingId));
}

// The spelling most of the asks use, and at a tie the one from the posting with
// the highest id.
function spellingOf(asks: readonly PostingAsk[]): string {
  const [[spelling]] = [...Map.groupBy(asks, ({ name }) => name)].toSorted(
    ([, first], [, second]) =>
      second.length - first.length ||
      highestPostingIdOf(second) - highestPostingIdOf(first),
  );
  return spelling;
}

// By the kind most asks have. A tie of duty and people skill is the work.
function groupOf(asks: readonly PostingAsk[]): AskedSkillGroup {
  const [{ kind, name }] = asks;
  if (kind === "technology") {
    return "technology";
  }
  if (BACKGROUND_NAMES.has(name)) {
    return "background";
  }
  const peopleCount = asks.filter((ask) => ask.kind === "people").length;
  return peopleCount * 2 > asks.length ? "people" : "work";
}

function skillOf(key: string, asks: readonly PostingAsk[]): AskedSkill {
  const [first] = asks;
  const kind = skillKindOf(first);
  const name = kind === "technology" ? spellingOf(asks) : shownNameOf(first);
  return { key, kind, name, group: groupOf(asks), asks };
}

// Technologies join by joinedNameOf, and any other ask by its saved name.
export function askedSkillsOf(
  asks: readonly PostingAsk[],
  swaps: readonly TermSwap[],
): AskedSkill[] {
  const bySkill = Map.groupBy(asks, (ask) => keyOf(ask, swaps));
  return [...bySkill].map(([key, own]) => skillOf(key, own));
}
