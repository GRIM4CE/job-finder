// The words of a bullet: its brackets, such as the optional "[in React]" and the
// choice "[React | Vue]", and the spellings the owner says are one.
import type {
  AskLabel,
  AskRow,
  FrameworkLead,
} from "@job-finder/database/deep-read-queries";
import type { Tweak as StoredTweak } from "@job-finder/database/resume-queries";
import {
  namingPlacesIn,
  namingsIn,
} from "@job-finder/posting-reading/ask-label";
import { spacedText } from "@job-finder/posting-reading/posting-text";
import {
  isSameTechnology,
  matchTechnology,
  spellingsOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";

export type Tweak = StoredTweak;

export type AskedName = {
  readonly name: string;
  readonly label: AskLabel;
  // Its place in the read.
  readonly position: number;
};

export type WordingContext = {
  // The technologies asked for, those only mentioned left out.
  readonly asks: readonly AskedName[];
  readonly rules: TechnologyRules;
  readonly frameworkLead: FrameworkLead | null;
};

// A comma or a full stop that ends what is before it, not the ".NET" kind.
const CLOSING_MARK = /^[,.](?![\p{L}\p{N}])/u;
const SCRIPT_ENDING_AFTER = /^[.\s]js(?![\p{L}\p{N}])/iu;

export const LABEL_RANKS: Readonly<Record<AskLabel, number>> = {
  critical: 0,
  required: 1,
  preferred: 2,
  mentioned: 3,
};

// The heavier ask first: by its label, then by its place in the read.
export function compareAsks(
  first: Pick<AskedName, "label" | "position">,
  second: Pick<AskedName, "label" | "position">,
): number {
  return (
    LABEL_RANKS[first.label] - LABEL_RANKS[second.label] ||
    first.position - second.position
  );
}

// The asks of every kind, the heaviest first, those only mentioned left out.
export function weighedAsksOf(asks: readonly AskRow[]): AskRow[] {
  return asks
    .filter(({ label }) => label !== "mentioned")
    .toSorted(compareAsks);
}

export function askedTechnologiesOf(asks: readonly AskRow[]): AskRow[] {
  return weighedAsksOf(asks).filter(({ kind }) => kind === "technology");
}

// The duties and people skills, which a model grades bullets for, in the read's
// order.
export function gradedAsksOf(asks: readonly AskRow[]): AskRow[] {
  return asks.filter(
    ({ kind, label }) => kind !== "technology" && label !== "mentioned",
  );
}

// The words hold the name in any spelling the swaps give it.
export function isWritten(
  words: string,
  name: string,
  { swaps }: TechnologyRules,
): boolean {
  return spellingsOf(name, swaps).some(
    (spelling) => namingsIn(words, spelling).length > 0,
  );
}

// The words hold the ask's name, or a tag of the bullet that is the same thing.
export function isNamedIn(
  words: string,
  askName: string,
  tags: readonly string[],
  rules: TechnologyRules,
): boolean {
  const sameTags = tags.filter(
    (tag) => matchTechnology([tag], askName, rules) === "full",
  );
  return [askName, ...sameTags].some((name) => isWritten(words, name, rules));
}

// The heaviest ask the words name.
function heaviestNamed(
  words: string,
  tags: readonly string[],
  { asks, rules }: WordingContext,
): AskedName | undefined {
  return asks
    .filter(({ name }) => isNamedIn(words, name, tags, rules))
    .toSorted(compareAsks)
    .at(0);
}

// One side naming React and another naming Vue. A side that names both is not
// two sides.
function frameworkSides(
  sides: readonly string[],
  rules: TechnologyRules,
): { react: string; vue: string } | undefined {
  const naming = (name: string) =>
    sides.filter((side) => isWritten(side, name, rules));
  return naming("React")
    .flatMap((react) => naming("Vue").map((vue) => ({ react, vue })))
    .find(({ react, vue }) => react !== vue);
}

// The side that names the heaviest ask. Sides are equal when none of them names
// an ask, or more than one names that same one. Of those, one that names it by
// its own name goes before one that names what only proves it.
function choiceOf(
  before: string,
  sides: readonly string[],
  tags: readonly string[],
  context: WordingContext,
): Tweak {
  const named = sides.map((side) => ({
    side,
    ask: heaviestNamed(side, tags, context),
  }));
  const heaviest = named
    .flatMap(({ ask }) => ask ?? [])
    .toSorted(compareAsks)
    .at(0);
  const tied = named
    .filter(({ ask }) => ask === heaviest)
    .map(({ side }) => side);
  const byName = { ...context.rules, pairs: [] };
  const itself = tied.filter(
    (side) =>
      heaviest !== undefined && isNamedIn(side, heaviest.name, tags, byName),
  );
  const equal = itself.length > 0 ? itself : tied;
  const picked = (after: string, cause: Tweak["cause"]): Tweak => ({
    kind: "choice_picked",
    before,
    after,
    cause,
  });
  if (equal.length === 1) {
    return picked(equal[0], "asked");
  }
  const frameworks = frameworkSides(equal, context.rules);
  return frameworks === undefined
    ? picked(equal[0], "first_side")
    : picked(
        context.frameworkLead === "react" ? frameworks.react : frameworks.vue,
        "framework_lead",
      );
}

function phraseOf(
  before: string,
  words: string,
  tags: readonly string[],
  context: WordingContext,
): Tweak {
  return heaviestNamed(words, tags, context) === undefined
    ? { kind: "bracket_dropped", before, after: "", cause: "not_asked" }
    : { kind: "bracket_kept", before, after: words, cause: "asked" };
}

type Bracket = {
  readonly start: number;
  readonly end: number;
  // With its marks.
  readonly whole: string;
};

// Each "[" with the first "]" after it. A pattern takes far too long on many
// "[" that nothing closes.
function bracketsOf(text: string): Bracket[] {
  const brackets: Bracket[] = [];
  let start = text.indexOf("[");
  while (start !== -1) {
    const close = text.indexOf("]", start);
    if (close === -1) {
      break;
    }
    const end = close + 1;
    brackets.push({ start, end, whole: text.slice(start, end) });
    start = text.indexOf("[", end);
  }
  return brackets;
}

// One tweak for each bracket of the text, in its order.
export function settleBrackets(
  text: string,
  tags: readonly string[],
  context: WordingContext,
): readonly Tweak[] {
  return bracketsOf(text).map(({ whole }) => {
    const sides = whole
      .slice(1, -1)
      .split("|")
      .map((side) => side.trim());
    return sides.length > 1
      ? choiceOf(whole, sides, tags, context)
      : phraseOf(whole, sides[0], tags, context);
  });
}

// What is left of two halves with nothing between them: no double space, and
// none before a comma or a full stop.
function joined(left: string, right: string): string {
  const start = left.trimEnd();
  const rest = right.trimStart();
  const isSpaced = start !== left || rest !== right;
  const isTight = start === "" || rest === "" || CLOSING_MARK.test(rest);
  return isSpaced && !isTight ? `${start} ${rest}` : `${start}${rest}`;
}

export type SpellingPlace = {
  readonly start: number;
  readonly end: number;
  // As the line has it.
  readonly text: string;
};

type Place = Pick<SpellingPlace, "start" | "end">;

// A ".js" or " js" right after a spelling is part of it, when the app takes the
// two for one name.
function withScriptEnding(line: string, { start, end }: Place): Place {
  const ending = SCRIPT_ENDING_AFTER.exec(line.slice(end))?.[0].length ?? 0;
  const longer = end + ending;
  const isOneName = isSameTechnology(
    spacedText(line.slice(start, end)),
    spacedText(line.slice(start, longer)),
    [],
  );
  return { start, end: isOneName ? longer : end };
}

const lengthOf = ({ start, end }: Place) => end - start;

// Where the spellings stand in a line as whole words, the longest first and none
// over another. One inside a longer name to keep is left out.
export function spellingPlacesIn(
  line: string,
  spellings: readonly string[],
  keptNames: readonly string[],
): SpellingPlace[] {
  const kept = keptNames.flatMap((name) => namingPlacesIn(line, name));
  const isKept = (place: Place) =>
    kept.some(
      (name) =>
        name.start <= place.start &&
        name.end >= place.end &&
        lengthOf(name) > lengthOf(place),
    );
  const longestFirst = spellings
    .flatMap((spelling) => namingPlacesIn(line, spelling))
    .map((place) => withScriptEnding(line, place))
    .filter((place) => !isKept(place))
    .toSorted(
      (first, second) =>
        lengthOf(second) - lengthOf(first) || first.start - second.start,
    );
  const taken: Place[] = [];
  for (const place of longestFirst) {
    if (
      taken.every(({ start, end }) => place.end <= start || place.start >= end)
    ) {
      taken.push(place);
    }
  }
  return taken
    .toSorted((first, second) => first.start - second.start)
    .map(({ start, end }) => ({ start, end, text: line.slice(start, end) }));
}

// The words with each spelling a swap tweak took out put in again. The names are
// the bullet's tags, and the spellings those the swaps held at the build.
export function swappedWords(
  words: string,
  tweaks: readonly Tweak[],
  keptNames: readonly string[],
  spellings: readonly string[] = [],
): string {
  const swaps = tweaks.filter(({ kind }) => kind === "swap");
  if (swaps.length === 0) {
    return words;
  }
  const changes = new Map(swaps.map(({ before, after }) => [before, after]));
  const sought = swaps.flatMap(({ before, after }) => [before, after]);
  return spellingPlacesIn(
    words,
    [...sought, ...spellings],
    keptNames,
  ).reduceRight(
    (written, { start, end, text }) =>
      `${written.slice(0, start)}${changes.get(text) ?? text}${written.slice(end)}`,
    words,
  );
}

// The line's final words. The last bracket goes first, so the places of the
// earlier ones stay where they were, and the swaps come after all of them.
export function wordsOf(
  text: string,
  tweaks: readonly Tweak[],
  keptNames: readonly string[] = [],
  spellings: readonly string[] = [],
): string {
  const settled = bracketsOf(text).reduceRight((words, bracket, index) => {
    const left = words.slice(0, bracket.start);
    const right = words.slice(bracket.end);
    const after = tweaks[index]?.after ?? "";
    return after === "" ? joined(left, right) : `${left}${after}${right}`;
  }, text);
  return swappedWords(settled, tweaks, keptNames, spellings);
}
