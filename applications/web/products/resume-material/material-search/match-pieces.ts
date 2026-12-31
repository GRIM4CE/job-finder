import type { BracketPiece } from "../material-list/bracket-pieces";

export type MatchPiece = BracketPiece & { readonly isMatch: boolean };

const SYNTAX_CHARACTERS = /[$()*+.?[\\\]^{|}]/g;

// The runs the trimmed text is found in, places that overlap joined. Offsets into
// a lowercased copy would drift where changing case changes a text's length.
export function findMatches(text: string, searchText: string) {
  const sought = searchText.trim();
  if (sought === "") {
    return [];
  }
  const source = sought.replaceAll(SYNTAX_CHARACTERS, String.raw`\$&`);
  const runs: { from: number; to: number }[] = [];
  // A lookahead takes no text, so a place that starts inside another is found.
  for (const place of text.matchAll(new RegExp(`(?=(${source}))`, "giu"))) {
    const from = place.index;
    const to = from + place[1].length;
    const previous = runs.at(-1);
    if (previous !== undefined && from < previous.to) {
      previous.to = to;
    } else {
      runs.push({ from, to });
    }
  }
  return runs;
}

// The pieces cut again where a match starts or ends, so that one match can run
// across a bracket's edge and each side keep its own color.
export function markMatches(
  pieces: readonly BracketPiece[],
  searchText: string,
): readonly MatchPiece[] {
  const text = pieces.map((piece) => piece.text).join("");
  const matches = findMatches(text, searchText);
  const edges = [...new Set(matches.flatMap(({ from, to }) => [from, to]))];
  let pieceEnd = 0;
  return pieces.flatMap((piece) => {
    const pieceStart = pieceEnd;
    pieceEnd += piece.text.length;
    const inside = edges.filter((at) => at > pieceStart && at < pieceEnd);
    const starts = [pieceStart, ...inside];
    return starts.map((start, index) => ({
      text: text.slice(start, starts[index + 1] ?? pieceEnd),
      isBracketed: piece.isBracketed,
      isMatch: matches.some(({ from, to }) => start >= from && start < to),
    }));
  });
}
