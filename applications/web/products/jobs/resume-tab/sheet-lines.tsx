import type { BoldSpan } from "@job-finder/database/resume-queries";
import { ResumeTextLine } from "@job-finder/design-system/resume-text";
import { Fragment, type ReactNode } from "react";
import { boldedPieces, linedPieces, splitAtLastWord } from "./lined-pieces";
import { NamedPieces } from "./named-pieces";
import type { Piece } from "./named-skills";
import styles from "./resume-tab.module.scss";

// What follows the pieces shares a span with their last word, so that the two
// never part.
function FollowedPieces({
  pieces,
  after,
}: {
  readonly pieces: readonly Piece[];
  readonly after: ReactNode;
}) {
  if (after === undefined) {
    return <NamedPieces pieces={pieces} />;
  }
  const [before, lastWord] = splitAtLastWord(pieces);
  return (
    <>
      <NamedPieces pieces={before} />
      <span className={styles.ending}>
        <NamedPieces pieces={lastWord} />
        {after}
      </span>
    </>
  );
}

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
    return <FollowedPieces pieces={pieces} after={after} />;
  }
  return parts.map((part, index) => {
    const isLast = index === parts.length - 1;
    // Two lines may hold the same words, and none moves.
    const key = `${String(index)} ${part.map(({ text }) => text).join("")}`;
    return (
      <Fragment key={key}>
        {index === 0 ? null : " "}
        <ResumeTextLine>
          <FollowedPieces pieces={part} after={isLast ? after : undefined} />
        </ResumeTextLine>
      </Fragment>
    );
  });
}

// A text with no skill marked in it.
export function PlainLines({
  lines,
  text,
  bold = [],
}: {
  readonly lines: readonly string[] | undefined;
  readonly text: string;
  readonly bold?: readonly BoldSpan[];
}) {
  const pieces = boldedPieces([{ text, tone: undefined }], bold);
  return <SheetLines lines={lines} pieces={pieces} />;
}
