// The lines of a description, the way two texts are compared, the places that
// hold a quote, and the posting's own sentences there.

const LINE_BREAK = /\r\n|\r|\n/;
const SINGLE_QUOTES = /[‘’‚‛′]/g;
const DOUBLE_QUOTES = /[“”„‟″]/g;
const DASHES = /[–—]/g;
const SPACE = /\s/;
const QUOTE_EDGES = new Set(" .,;:-•*\"'");
const SPACES = /\s+/g;
const SHORTEST_QUOTE = 2;
const LINE_START = /^\s*(?:[-•*]\s*)?/;
const SENTENCE_BREAK = /(?<=[.!?])(?<!\b(?:e\.g|i\.e)\.)\s+(?=[A-Z"“(])/;

export type FoundQuote = {
  // The description's own text at the first place, on one line.
  readonly ownText: string;
  // The index of every line that holds the quote, from 0.
  readonly lineIndexes: readonly number[];
};

export function linesOf(description: string): readonly string[] {
  return description.split(LINE_BREAK);
}

function straightened(text: string): string {
  return text
    .replaceAll(SINGLE_QUOTES, "'")
    .replaceAll(DOUBLE_QUOTES, '"')
    .replaceAll(DASHES, "-");
}

// Straight quotes, hyphens and single spaces, in the case as written.
export function spacedText(text: string): string {
  return straightened(text).replaceAll(SPACES, " ");
}

type PlacedText = {
  readonly text: string;
  // Where each character of the text starts and ends in the original.
  readonly starts: readonly number[];
  readonly ends: readonly number[];
};

function placedText(
  original: string,
  writtenAs: (character: string) => string,
): PlacedText {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of original) {
    const end = offset + character.length;
    const isSpace = SPACE.test(character);
    if (isSpace && text.endsWith(" ")) {
      ends[ends.length - 1] = end;
    } else {
      const added = isSpace ? " " : writtenAs(character);
      text += added;
      for (let unit = 0; unit < added.length; unit += 1) {
        starts.push(offset);
        ends.push(end);
      }
    }
    offset = end;
  }
  return { text, starts, ends };
}

// Straightening keeps the length, so the places are those of the original too.
function comparedWithPlaces(original: string): PlacedText {
  return placedText(straightened(original), (character) =>
    character.toLowerCase(),
  );
}

// spacedText, with the place each of its characters has in the original.
export function spacedWithPlaces(original: string): PlacedText {
  return placedText(straightened(original), (character) => character);
}

// Lowercase, with straight quotes, hyphens and single spaces. It runs on every
// line of every posting, so it does not go character by character. A capital
// sigma is lowered first, because its lowercase depends on what is around it.
export function comparedText(text: string): string {
  return spacedText(text).replaceAll("Σ", "σ").toLowerCase().trim();
}

type Span = { readonly start: number; readonly end: number };

function spanOf(original: string, sought: string): Span | undefined {
  const { text, starts, ends } = comparedWithPlaces(original);
  const at = text.indexOf(sought);
  return at === -1
    ? undefined
    : { start: starts[at], end: ends[at + sought.length - 1] };
}

// Each run of spaces with a line break in it, as one space.
function onOneLine(text: string): string {
  return text.replaceAll(SPACES, (run) => (run.includes("\n") ? " " : run));
}

// For a quote that no single line holds: line breaks count as spaces, and its
// place is the line where it starts.
function foundAcrossLines(
  lines: readonly string[],
  sought: string,
): FoundQuote | undefined {
  const whole = lines.join("\n");
  const span = spanOf(whole, sought);
  if (span === undefined) {
    return undefined;
  }
  return {
    ownText: onOneLine(whole.slice(span.start, span.end)),
    lineIndexes: [whole.slice(0, span.start).split("\n").length - 1],
  };
}

// The words of a quote that are looked for, without the marks around them. A
// pattern for the end takes far too long on a long run of marks.
function soughtText(quote: string): string {
  const text = comparedText(quote);
  let start = 0;
  let end = text.length;
  while (start < end && QUOTE_EDGES.has(text[start])) {
    start += 1;
  }
  while (end > start && QUOTE_EDGES.has(text[end - 1])) {
    end -= 1;
  }
  return text.slice(start, end);
}

export function findQuote(
  description: string,
  quote: string,
): FoundQuote | undefined {
  const sought = soughtText(quote);
  if (sought.length < SHORTEST_QUOTE) {
    return undefined;
  }
  const lines = linesOf(description);
  const lineIndexes = lines.flatMap((line, index) =>
    comparedText(line).includes(sought) ? [index] : [],
  );
  if (lineIndexes.length === 0) {
    return foundAcrossLines(lines, sought);
  }
  const first = lines[lineIndexes[0]];
  const span = spanOf(first, sought);
  return span === undefined
    ? undefined
    : { ownText: first.slice(span.start, span.end), lineIndexes };
}

type Sentence = {
  readonly line: number;
  // Its place in the line, or -1 for the whole line.
  readonly place: number;
  readonly text: string;
};

// The whole line when no single sentence of it holds the words.
function sentenceHolding(
  lines: readonly string[],
  line: number,
  sought: string,
): Sentence {
  const whole = lines[line].replace(LINE_START, "").trimEnd();
  const sentences = whole.split(SENTENCE_BREAK);
  const place = sentences.findIndex((sentence) =>
    comparedText(sentence).includes(sought),
  );
  return { line, place, text: place === -1 ? whole : sentences[place] };
}

// Each sentence of the posting that holds a quote, once and in the posting's
// order. A quote the description does not hold follows as it was saved.
export function postingLinesOf(
  quotes: readonly string[],
  description: string,
): readonly string[] {
  const lines = linesOf(description);
  const sentences: Sentence[] = [];
  const missing: string[] = [];
  for (const quote of quotes) {
    const found = findQuote(description, quote);
    if (found === undefined) {
      missing.push(quote);
      continue;
    }
    const sought = soughtText(quote);
    sentences.push(
      ...found.lineIndexes.map((line) => sentenceHolding(lines, line, sought)),
    );
  }
  const inOrder = sentences
    .toSorted((a, b) => a.line - b.line || a.place - b.place)
    .map((sentence) => sentence.text);
  const shown = new Map(
    [...inOrder, ...missing].map((text) => [comparedText(text), text]),
  );
  return [...shown.values()];
}
