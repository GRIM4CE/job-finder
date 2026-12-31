import type { Instruction } from "@job-finder/database/deep-read-queries";
import {
  Highlight,
  type HighlightTone,
} from "@job-finder/design-system/highlight";
import { Text } from "@job-finder/design-system/text";
import { instructionLinesOf } from "./instruction-lines";
import styles from "./job-page.module.scss";

const TONES: Readonly<Record<Instruction["kind"], HighlightTone>> = {
  how_to_apply: "note",
  suspicious: "warning",
};

// The lines are a stranger's text (record 0004): shown as characters, never as
// markup or a link.
export function PostingInstructions({
  instructions,
}: {
  readonly instructions: string | null | undefined;
}) {
  const lines = instructionLinesOf(instructions);
  if (lines.length === 0) {
    return null;
  }
  return (
    <div className={styles.instructions}>
      {lines.map(({ kind, quote }) => (
        <Text
          key={quote}
          as="p"
          variant="body"
          className={styles.instructionLine}
        >
          {kind === "suspicious" ? (
            <span className={styles.screenReaderOnly}>Suspicious: </span>
          ) : null}
          <Highlight tone={TONES[kind]}>{quote}</Highlight>
        </Text>
      ))}
    </div>
  );
}
