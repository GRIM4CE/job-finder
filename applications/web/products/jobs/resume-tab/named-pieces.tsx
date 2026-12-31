import { Highlight } from "@job-finder/design-system/highlight";
import { Fragment } from "react";
import type { Piece } from "./named-skills";

// A line of the resume, each skill's name in it marked.
export function NamedPieces({ pieces }: { readonly pieces: readonly Piece[] }) {
  let at = 0;
  return pieces.map(({ text, tone }) => {
    const key = at;
    at += text.length;
    return tone === undefined ? (
      <Fragment key={key}>{text}</Fragment>
    ) : (
      <Highlight key={key} tone={tone}>
        {text}
      </Highlight>
    );
  });
}
