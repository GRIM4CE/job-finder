// A text's pieces cut at its words: by the lines the PDF broke it into, and
// before its last word. No database.
import type { Piece } from "./named-skills.ts";

const WORD = /\S+/g;

// The parts of the pieces between two places of their joined text.
function piecesWithin(
  pieces: readonly Piece[],
  start: number,
  end: number,
): Piece[] {
  let at = 0;
  return pieces.flatMap(({ text, tone }) => {
    const from = at;
    at += text.length;
    const part = text.slice(Math.max(start - from, 0), Math.max(end - from, 0));
    return part === "" ? [] : [{ text: part, tone }];
  });
}

export function splitAtLastWord(pieces: readonly Piece[]): [Piece[], Piece[]] {
  const text = pieces.map((piece) => piece.text).join("");
  const start = [...text.matchAll(WORD)].at(-1)?.index ?? 0;
  return [
    piecesWithin(pieces, 0, start),
    piecesWithin(pieces, start, text.length),
  ];
}

// Undefined where the lines do not spell the words of the pieces, so that such a
// text is drawn whole.
export function linedPieces(
  pieces: readonly Piece[],
  lines: readonly string[],
): Piece[][] | undefined {
  const text = pieces.map((piece) => piece.text).join("");
  const words = [...text.matchAll(WORD)];
  const lineWords = lines.map((line) => line.match(WORD) ?? []);
  const spelled = words.map(([word]) => word).join(" ");
  if (lineWords.flat().join(" ") !== spelled) {
    return undefined;
  }
  let taken = 0;
  return lineWords.map(({ length }) => {
    const first = words[taken];
    const last = words[taken + length - 1];
    taken += length;
    return piecesWithin(pieces, first.index, last.index + last[0].length);
  });
}
