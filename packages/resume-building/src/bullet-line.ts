// One bullet of the bank with its brackets settled, and what it matches: a
// technology by its final words, a duty or a people skill by its grade.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { ResumeBullet } from "@job-finder/portfolio-client/resume-bank";
import { namingsIn } from "@job-finder/posting-reading/ask-label";
import { spacedText } from "@job-finder/posting-reading/posting-text";
import {
  isSameTechnology,
  matchTechnology,
  swappedSpellingsOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import {
  compareAsks,
  gradedAsksOf,
  isWritten,
  type Tweak,
  type WordingContext,
  wordsOf,
} from "./bullet-wording.ts";
import type { PickGrade } from "./grade-bullets.ts";

export type LineContext = Omit<WordingContext, "asks"> & {
  // The technologies asked for, the heaviest first, those only mentioned left
  // out.
  readonly asks: readonly AskRow[];
  // What the grades match, by the bullet's id in the file.
  readonly graded: GradedMatches;
  readonly thisYear: number;
};

export type LineMatch = {
  readonly ask: AskRow;
  readonly match: "full" | "soft";
  readonly reason: string | null;
};

export type GradedMatches = ReadonlyMap<string, readonly LineMatch[]>;

export type BulletLine = {
  readonly bullet: ResumeBullet;
  readonly entryKey: string;
  // Its place in the file.
  readonly order: number;
  readonly tweaks: readonly Tweak[];
  readonly words: string;
  // The first is the line's own ask.
  readonly matches: readonly LineMatch[];
};

export type LineSource = Pick<BulletLine, "bullet" | "entryKey" | "order">;

const MATCH_LEVELS = { full: 0, soft: 1 } as const;
const NO_MATCH_LEVEL = 2;
// A year this far back, or later, is one of the last five.
const RECENT_YEARS = 5;
// Digits with their commas and decimal point, and a % or unit letters that
// touch them.
const NUMBER = /\d+(?:[.,]\d+)*(?:%|\p{L}+)?/gu;
const DIGIT = /\d/;

export function isRecentYear(year: number, thisYear: number): boolean {
  return year >= thisYear - RECENT_YEARS;
}

function isInside(inner: RegExpExecArray, outer: RegExpExecArray): boolean {
  return (
    inner.index >= outer.index &&
    inner.index + inner[0].length <= outer.index + outer[0].length
  );
}

// The digits inside a name, such as "Vue 3", are not a number. Every name is
// found in one unchanged text, so the places all count from its start.
export function numbersIn(words: string, names: readonly string[]): string[] {
  const text = spacedText(words);
  const places = names
    .filter((name) => DIGIT.test(name))
    .flatMap((name) => namingsIn(text, name));
  return [...text.matchAll(NUMBER)]
    .filter((number) => !places.some((name) => isInside(number, name)))
    .map(([number]) => number);
}

// The names are those whose own digits do not count.
export function hasNumber(words: string, names: readonly string[]): boolean {
  return numbersIn(words, names).length > 0;
}

export function levelOf(match: LineMatch | undefined): number {
  return match === undefined ? NO_MATCH_LEVEL : MATCH_LEVELS[match.match];
}

export function matchFor(line: BulletLine, ask: AskRow): LineMatch | undefined {
  return line.matches.find((match) => match.ask.id === ask.id);
}

// Full before soft before none, then the heavier ask.
export function compareMatches(
  first: LineMatch | undefined,
  second: LineMatch | undefined,
): number {
  const byLevel = levelOf(first) - levelOf(second);
  if (byLevel !== 0 || first === undefined || second === undefined) {
    return byLevel;
  }
  return compareAsks(first.ask, second.ask);
}

// The asks the line fully proves.
export function provenAsksOf({ matches }: BulletLine): AskRow[] {
  return matches.filter(({ match }) => match === "full").map(({ ask }) => ask);
}

// A pair holds whichever of the two bullets names the other (record 0159).
export function isPaired(first: ResumeBullet, second: ResumeBullet): boolean {
  const names = (one: ResumeBullet, other: ResumeBullet) =>
    one.notWith?.includes(other.id) === true;
  return names(first, second) || names(second, first);
}

export function tagsOf({ technology, skills }: ResumeBullet): string[] {
  return [...technology, ...skills];
}

// The full and soft grades, by the bullet's id in the file. A grade that only
// touches its ask matches nothing.
export function gradedMatchesOf(
  asks: readonly AskRow[],
  grades: readonly PickGrade[],
): GradedMatches {
  const graded = new Map(gradedAsksOf(asks).map((ask) => [ask.id, ask]));
  const matches = grades.flatMap(({ askId, bulletKey, match, reason }) => {
    const ask = graded.get(askId);
    return ask === undefined || (match !== "full" && match !== "soft")
      ? []
      : [{ bulletKey, ask, match, reason }];
  });
  return Map.groupBy(matches, ({ bulletKey }) => bulletKey);
}

// Between two tags that match as well, the ask's own name goes first, then a
// proof pair, then a close one.
const TAG_KIND_RANKS = { name: 0, proof: 1, close: 2 } as const;

// How one tag of a bullet matches an ask in these words.
type TagMatch = {
  readonly tag: string;
  readonly kind: keyof typeof TAG_KIND_RANKS;
  readonly match: LineMatch["match"];
  readonly isTagWritten: boolean;
};

// Each tag by itself, the best first, and among equals the first tag.
function tagMatchesOf(
  tags: readonly string[],
  words: string,
  askName: string,
  rules: TechnologyRules,
): TagMatch[] {
  const isAskWritten = isWritten(words, askName, rules);
  return tags
    .flatMap((tag): TagMatch[] => {
      const found = matchTechnology([tag], askName, rules);
      if (found === "none") {
        return [];
      }
      const isTagWritten = isWritten(words, tag, rules);
      const isFull = found === "full" && (isAskWritten || isTagWritten);
      const pairKind = found === "full" ? "proof" : "close";
      const isOwnName = isSameTechnology(tag, askName, rules.swaps);
      const kind = isOwnName ? "name" : pairKind;
      return [{ tag, kind, match: isFull ? "full" : "soft", isTagWritten }];
    })
    .toSorted(
      (first, second) =>
        MATCH_LEVELS[first.match] - MATCH_LEVELS[second.match] ||
        TAG_KIND_RANKS[first.kind] - TAG_KIND_RANKS[second.kind],
    );
}

// Of the tag that won. A full match whose words name the ask speaks of the ask
// alone, whichever tag proves it.
function technologyReasonOf(
  askName: string,
  { tag, kind, match, isTagWritten }: TagMatch,
  isAskWritten: boolean,
): string {
  const isFull = match === "full";
  if (kind === "name" || (isFull && isAskWritten)) {
    return isFull
      ? `Names ${askName}.`
      : `Used ${askName}, but the line does not name it.`;
  }
  if (kind === "proof") {
    return isFull
      ? `Names ${tag}, which proves ${askName}.`
      : `Used ${tag}, which proves ${askName}, but the line does not name it.`;
  }
  const verb = isTagWritten ? "Names" : "Used";
  return `${verb} ${tag}, which comes close to ${askName}.`;
}

// The technologies the words match.
function technologyMatchesOf(
  tags: readonly string[],
  words: string,
  { asks, rules }: Pick<LineContext, "asks" | "rules">,
): LineMatch[] {
  return asks.flatMap((ask): LineMatch[] => {
    const best = tagMatchesOf(tags, words, ask.name, rules).at(0);
    if (best === undefined) {
      return [];
    }
    const reason = technologyReasonOf(
      ask.name,
      best,
      isWritten(words, ask.name, rules),
    );
    return [{ ask, match: best.match, reason }];
  });
}

// What the bullet matches in these words, the best first.
export function matchesOf(
  bullet: ResumeBullet,
  words: string,
  context: Pick<LineContext, "asks" | "rules" | "graded">,
): LineMatch[] {
  return [
    ...technologyMatchesOf(tagsOf(bullet), words, context),
    ...(context.graded.get(bullet.id) ?? []),
  ].sort(compareMatches);
}

export function lineOf(
  { bullet, entryKey, order }: LineSource,
  tweaks: readonly Tweak[],
  context: LineContext,
): BulletLine {
  const words = wordsOf(bullet.text, tweaks);
  const matches = matchesOf(bullet, words, context);
  return { bullet, entryKey, order, tweaks, words, matches };
}

// Which of two bullets is the better one: the better match; then a year in the
// last five, a digit, being picked already, the later year and the file's order.
export function byMerit(
  level: (line: BulletLine) => number,
  { thisYear, rules }: LineContext,
  pickedIds: ReadonlySet<string> = new Set(),
): (first: BulletLine, second: BulletLine) => number {
  const swapped = swappedSpellingsOf(rules.swaps);
  const merits = ({ bullet, words }: BulletLine) => [
    Number(isRecentYear(bullet.year, thisYear)),
    Number(hasNumber(words, swapped)),
    Number(pickedIds.has(bullet.id)),
    bullet.year,
  ];
  return (first, second) => {
    const theirs = merits(second);
    const better = merits(first)
      .map((merit, index) => theirs[index] - merit)
      .find((difference) => difference !== 0);
    return (
      level(first) - level(second) || (better ?? first.order - second.order)
    );
  };
}
