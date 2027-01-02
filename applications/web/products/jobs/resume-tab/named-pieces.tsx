import { Highlight } from "@job-finder/design-system/highlight";
import { ResumeTextBold } from "@job-finder/design-system/resume-text";
import { Fragment } from "react";
import type { Piece } from "./named-skills";

// A line of the resume, each skill's name in it marked and its keywords bold.
export function NamedPieces({ pieces }: { readonly pieces: readonly Piece[] }) {
  let at = 0;
  return pieces.map(({ text, tone, isBold }) => {
    const key = at;
    at += text.length;
    const words =
      tone === undefined ? text : <Highlight tone={tone}>{text}</Highlight>;
    return isBold ? (
      <ResumeTextBold key={key}>{words}</ResumeTextBold>
    ) : (
      <Fragment key={key}>{words}</Fragment>
    );
  });
}
