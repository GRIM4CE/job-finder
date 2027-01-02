// The pieces of a line of the resume, each word that names a skill with its
// tone. No database.
import type { BuiltResumeAsk } from "@job-finder/database/resume-queries";
import type { HighlightTone } from "@job-finder/design-system/highlight";
import { namingPlacesIn } from "@job-finder/posting-reading/ask-label";
import {
  matchTechnology,
  spellingsOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";

export type SkillTone = Extract<
  HighlightTone,
  "technology" | "skill" | "plain-skill"
>;

export type Piece = {
  readonly text: string;
  // Undefined for words that name no skill.
  readonly tone: SkillTone | undefined;
  readonly isBold?: boolean;
};

export type SkillWords = {
  // The resume's asks. One only mentioned is not asked for.
  readonly asks: readonly Pick<BuiltResumeAsk, "name" | "kind" | "label">[];
  // The bank's own names: a bullet's tags, or its skill list.
  readonly bankNames: readonly string[];
  readonly rules: TechnologyRules;
};

type Naming = {
  readonly start: number;
  readonly end: number;
  readonly tone: SkillTone;
};

const TONE_RANKS: Readonly<Record<SkillTone, number>> = {
  technology: 0,
  skill: 1,
  "plain-skill": 2,
};

// A technology asked for, or the same thing as one, then a duty or a people
// skill asked for by these words.
function toneOf(word: string, { asks, rules }: SkillWords): SkillTone {
  const isTechnology = asks.some(
    ({ name, kind }) =>
      kind === "technology" && matchTechnology([word], name, rules) === "full",
  );
  if (isTechnology) {
    return "technology";
  }
  const isSkill = asks.some(
    ({ name, kind }) =>
      kind !== "technology" && name.toLowerCase() === word.toLowerCase(),
  );
  return isSkill ? "skill" : "plain-skill";
}

// Of two that overlap, the longer one. In the line's order.
function namingsOf(line: string, words: SkillWords): Naming[] {
  const asked = words.asks.filter(({ label }) => label !== "mentioned");
  const counted = { ...words, asks: asked };
  const found = [...asked.map(({ name }) => name), ...words.bankNames].flatMap(
    (word) => {
      const tone = toneOf(word, counted);
      return spellingsOf(word, words.rules.swaps)
        .flatMap((spelling) => namingPlacesIn(line, spelling))
        .map((place) => ({ ...place, tone }));
    },
  );
  const longestFirst = found.toSorted(
    (first, second) =>
      second.end - second.start - (first.end - first.start) ||
      first.start - second.start ||
      TONE_RANKS[first.tone] - TONE_RANKS[second.tone],
  );
  const kept: Naming[] = [];
  for (const naming of longestFirst) {
    if (
      kept.every(({ start, end }) => naming.end <= start || naming.start >= end)
    ) {
      kept.push(naming);
    }
  }
  return kept.toSorted((first, second) => first.start - second.start);
}

export function namedSkillsOf(line: string, words: SkillWords): Piece[] {
  const pieces: Piece[] = [];
  let written = 0;
  for (const { start, end, tone } of namingsOf(line, words)) {
    pieces.push(
      { text: line.slice(written, start), tone: undefined },
      { text: line.slice(start, end), tone },
    );
    written = end;
  }
  pieces.push({ text: line.slice(written), tone: undefined });
  return pieces.filter(({ text }) => text !== "");
}
