import type { BoldSpan } from "@job-finder/database/resume-queries";
import { ResumeText } from "@job-finder/design-system/resume-text";
import { PlainLines } from "./sheet-lines";
import styles from "./resume-tab.module.scss";

// The result lines under the summary, bullets with no skill marked. `kept` is
// each one's lines in the PDF, and `bold` its bold spans.
export function ResultLines({
  lines,
  kept,
  bold,
}: {
  readonly lines: readonly string[];
  readonly kept: readonly (readonly string[])[] | undefined;
  readonly bold: readonly (readonly BoldSpan[])[] | undefined;
}) {
  return (
    <ul className={`${styles.lines} ${styles.resultLines}`}>
      {lines.map((line, index) => (
        <li key={line}>
          <ResumeText
            as="span"
            variant="body"
            isPaged={kept?.[index] !== undefined}
            className={styles.listText}
          >
            <PlainLines
              lines={kept?.[index]}
              text={line}
              bold={bold?.[index]}
            />
          </ResumeText>
        </li>
      ))}
    </ul>
  );
}
