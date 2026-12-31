import { Text } from "@job-finder/design-system/text";
import styles from "./posting-asks.module.scss";

// The posting's own words, from untrusted text (record 0004): text only, never
// markup. `emptyText` stands where there is no line to show.
export function PostingLines({
  lines,
  emptyText,
}: {
  readonly lines: readonly string[];
  readonly emptyText?: string;
}) {
  return (
    <div className={styles.lines}>
      {lines.length === 0 && emptyText !== undefined ? (
        <Text as="p" variant="small-body" className={styles.noLine}>
          {emptyText}
        </Text>
      ) : (
        lines.map((line) => (
          <Text key={line} as="p" variant="small-body" className={styles.line}>
            {line}
          </Text>
        ))
      )}
    </div>
  );
}
