// The keywords a piece of the bank marks as **words**. The browser reads this
// too, so it imports nothing.

// Counted in the characters of the plain words.
export type BoldSpan = { readonly start: number; readonly end: number };

// A pair around words on one line. One with no partner stays as written.
const MARKED_WORDS = /\*\*(.+?)\*\*/g;
const MARKS_LENGTH = "****".length;

export function markedWordsOf(text: string): {
  readonly words: string;
  readonly spans: readonly BoldSpan[];
} {
  const spans: BoldSpan[] = [];
  const words = text.replaceAll(
    MARKED_WORDS,
    (_marked, inside: string, at: number) => {
      // Each pair before this one is gone from the words.
      const start = at - spans.length * MARKS_LENGTH;
      spans.push({ start, end: start + inside.length });
      return inside;
    },
  );
  return { words, spans };
}
