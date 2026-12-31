import { ResumeTextLine } from "@job-finder/design-system/resume-text";
import { Fragment, type ReactNode } from "react";
import { linedPieces } from "./lined-pieces";
import { NamedPieces } from "./named-pieces";
import type { Piece } from "./named-skills";

// One text of the sheet, each line the PDF broke it into an element of its own,
// with a space between them. With no kept lines it is drawn whole.
export function SheetLines({
  lines,
  pieces,
  after,
}: {
  readonly lines: readonly string[] | undefined;
  readonly pieces: readonly Piece[];
  // What follows the last word.
  readonly after?: ReactNode;
}) {
  const parts = lines === undefined ? undefined : linedPieces(pieces, lines);
  if (parts === undefined) {
    return (
      <>
        <NamedPieces pieces={pieces} />
        {after}
      </>
    );
  }
  return parts.map((part, index) => {
    const isLast = index === parts.length - 1;
    // Two lines may hold the same words, and none moves.
    const key = `${String(index)} ${part.map(({ text }) => text).join("")}`;
    return (
      <Fragment key={key}>
        {index === 0 ? null : " "}
        <ResumeTextLine>
          <NamedPieces pieces={part} />
          {isLast ? after : null}
        </ResumeTextLine>
      </Fragment>
    );
  });
}

// A text with no skill marked in it.
export function PlainLines({
  lines,
  text,
}: {
  readonly lines: readonly string[] | undefined;
  readonly text: string;
}) {
  return <SheetLines lines={lines} pieces={[{ text, tone: undefined }]} />;
}
