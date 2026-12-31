import type { AskLabel } from "@job-finder/database/deep-read-queries";
import {
  comparedText,
  findQuote,
  linesOf,
  spacedText,
  spacedWithPlaces,
} from "./posting-text.ts";
import type { ReaderAsk } from "./read-posting.ts";

const BEFORE =
  /\b(?:tools?|tooling|technolog(?:y|ies)|frameworks?|services?|languages?|librar(?:y|ies)|platforms?)?\s*(?:like|such as|e\.g\.,?|for example)\s+[^.;:()]*$/i;
const AFTER =
  /^[^.;:()]*?\b(?:or similar|or other|or equivalent|or comparable)\b/i;
const PATTERN_CHARACTERS = /[.*+?^${}()|[\]\\]/g;
const LETTER = /\p{L}/gu;
const LONGEST_EXACT_CASE_NAME = 3;
const CRITICAL_PLACES = 3;

// Each place the name stands as a whole word. A short name, such as "Go",
// counts only in its exact case.
export function namingsIn(line: string, name: string): RegExpExecArray[] {
  const spaced = spacedText(name);
  const letterCount = spaced.match(LETTER)?.length ?? 0;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${spaced.replaceAll(PATTERN_CHARACTERS, "\\$&")}(?![\\p{L}\\p{N}])`,
    letterCount <= LONGEST_EXACT_CASE_NAME ? "gu" : "giu",
  );
  return [...spacedText(line).matchAll(pattern)];
}

// Where each naming stands in the line as it is written.
export function namingPlacesIn(
  line: string,
  name: string,
): { readonly start: number; readonly end: number }[] {
  const { starts, ends } = spacedWithPlaces(line);
  return namingsIn(line, name)
    .filter(([words]) => words !== "")
    .map(({ index, 0: words }) => ({
      start: starts[index],
      end: ends[index + words.length - 1],
    }));
}

function isExampleIn(line: string, name: string): boolean {
  const spaced = spacedText(line);
  const namings = namingsIn(line, name);
  return (
    namings.length > 0 &&
    namings.every(
      (naming) =>
        BEFORE.test(spaced.slice(0, naming.index)) ||
        AFTER.test(spaced.slice(naming.index + naming[0].length)),
    )
  );
}

// The lines that hold one of the ask's quotes, and for a technology every line
// that names it. Keyed by the compared text, so a repeated line counts once.
export function placesOf(
  ask: ReaderAsk,
  description: string,
): ReadonlyMap<string, string> {
  const lines = linesOf(description);
  const quoted = ask.quotes.flatMap(
    (quote) => findQuote(description, quote)?.lineIndexes ?? [],
  );
  const named =
    ask.kind === "technology"
      ? lines.flatMap((line, index) =>
          namingsIn(line, ask.name).length > 0 ? [index] : [],
        )
      : [];
  return new Map(
    [...quoted, ...named].map((index) => [
      comparedText(lines[index]),
      lines[index],
    ]),
  );
}

export function isOnlyAnExample(ask: ReaderAsk, description: string): boolean {
  return (
    ask.kind === "technology" &&
    [...placesOf(ask, description).values()].every((line) =>
      isExampleIn(line, ask.name),
    )
  );
}

export function labelOf(ask: ReaderAsk, description: string): AskLabel {
  if (isOnlyAnExample(ask, description) || ask.label === "mentioned") {
    return "mentioned";
  }
  return placesOf(ask, description).size >= CRITICAL_PLACES
    ? "critical"
    : ask.label;
}
