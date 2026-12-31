import { Highlight } from "@job-finder/design-system/highlight";
import { Text } from "@job-finder/design-system/text";
import { Fragment } from "react";
import { type MatchPiece, markMatches } from "../material-search/match-pieces";
import { splitBrackets } from "./bracket-pieces";

function Words({ piece }: { readonly piece: MatchPiece }) {
  return piece.isMatch ? <Highlight>{piece.text}</Highlight> : piece.text;
}

// The brackets stay, muted, at the size of the small body text around them.
export function BracketText({
  text,
  searchText = "",
}: {
  readonly text: string;
  readonly searchText?: string;
}) {
  return markMatches(splitBrackets(text), searchText).map((piece, index) =>
    piece.isBracketed ? (
      <Text key={index} as="span" variant="small-muted">
        <Words piece={piece} />
      </Text>
    ) : (
      <Fragment key={index}>
        <Words piece={piece} />
      </Fragment>
    ),
  );
}

// Text in which brackets mean nothing, such as a school or the location.
export function MarkedText({
  text,
  searchText,
}: {
  readonly text: string;
  readonly searchText: string;
}) {
  const whole = [{ text, isBracketed: false }];
  return markMatches(whole, searchText).map((piece, index) => (
    <Words key={index} piece={piece} />
  ));
}
