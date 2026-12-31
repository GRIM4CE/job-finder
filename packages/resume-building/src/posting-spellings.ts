// Which spelling the posting uses of each technology a swap names, and the
// change of a line to it (record 0138). It is the last step of a build.
import { type AskRow, quotesOf } from "@job-finder/database/deep-read-queries";
import { spacedText } from "@job-finder/posting-reading/posting-text";
import {
  joinedNameOf,
  swappedSpellingsOf,
  type TermSwap,
} from "@job-finder/posting-reading/technology-match";
import { compareAsks, spellingPlacesIn, type Tweak } from "./bullet-wording.ts";

export type PostingSpellings = {
  readonly swaps: readonly TermSwap[];
  // Every spelling the swaps hold.
  readonly swapped: readonly string[];
  // What the posting writes, by the name all its spellings are joined to.
  readonly wanted: ReadonlyMap<string, string>;
};

const lowered = (text: string) => spacedText(text).toLowerCase();

// The spelling as the row added first has it, whatever the letter case here.
// Undefined for words that are in no swap.
function typedAs(text: string, swapped: readonly string[]): string | undefined {
  return swapped.find((spelling) => lowered(spelling) === lowered(text));
}

// The first spelling of the name that the asks' quotes hold, the heaviest ask
// first. A quote whose first is in no swap gives none.
function quotedSpellingOf(
  name: string,
  asks: readonly AskRow[],
  { swaps, swapped }: Pick<PostingSpellings, "swaps" | "swapped">,
): string | undefined {
  const isOfName = (text: string) =>
    joinedNameOf(spacedText(text), swaps) === name;
  const quotes = asks
    .filter((ask) => isOfName(ask.name))
    .flatMap((ask) => quotesOf(ask));
  for (const quote of quotes) {
    const first = spellingPlacesIn(quote, swapped, []).find(({ text }) =>
      isOfName(text),
    );
    const typed = first && typedAs(first.text, swapped);
    if (typed !== undefined) {
      return typed;
    }
  }
  return undefined;
}

// From the technology asks of the save read, those only mentioned included.
export function postingSpellingsOf(
  asks: readonly AskRow[],
  swaps: readonly TermSwap[],
): PostingSpellings {
  const swapped = swappedSpellingsOf(swaps);
  const technologies = asks
    .filter(({ kind }) => kind === "technology")
    .toSorted(compareAsks);
  const names = new Set(
    swapped.map((spelling) => joinedNameOf(spelling, swaps)),
  );
  const wanted = [...names].flatMap((name) => {
    const found = quotedSpellingOf(name, technologies, { swaps, swapped });
    return found === undefined ? [] : [[name, found] as const];
  });
  return { swaps, swapped, wanted: new Map(wanted) };
}

// One tweak for each spelling of the line that is not the posting's, in the
// line's order. Letter case alone is never changed, and a spelling inside a
// longer name of those to keep stays.
export function swapTweaksOf(
  words: string,
  keptNames: readonly string[],
  { swaps, swapped, wanted }: PostingSpellings,
): Tweak[] {
  const changes = spellingPlacesIn(words, swapped, keptNames).flatMap(
    ({ text }) => {
      const after = wanted.get(joinedNameOf(spacedText(text), swaps));
      return after === undefined || lowered(after) === lowered(text)
        ? []
        : [[text, after] as const];
    },
  );
  return [...new Map(changes)].map(([before, after]) => ({
    kind: "swap",
    before,
    after,
    cause: "asked",
  }));
}

// Each name as the posting spells it, once, at its first place.
export function spelledNames(
  names: readonly string[],
  { swaps, wanted }: PostingSpellings,
): string[] {
  const spelled = names.map(
    (name) => wanted.get(joinedNameOf(name, swaps)) ?? name,
  );
  return spelled.filter(
    (name, index) =>
      spelled.findIndex((other) => lowered(other) === lowered(name)) === index,
  );
}
