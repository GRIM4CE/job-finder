export type BracketPiece = {
  readonly text: string;
  readonly isBracketed: boolean;
};

// The capturing group keeps each bracketed run in what split returns, at every
// odd position.
const BRACKETED_RUN = /(\[[^[\]]*\])/;

export function splitBrackets(text: string): readonly BracketPiece[] {
  return text
    .split(BRACKETED_RUN)
    .map((piece, index) => ({ text: piece, isBracketed: index % 2 === 1 }))
    .filter((piece) => piece.text !== "");
}
