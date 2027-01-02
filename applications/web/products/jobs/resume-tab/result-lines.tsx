import { ResumeText } from "@job-finder/design-system/resume-text";
import { PlainLines } from "./sheet-lines";
import styles from "./resume-tab.module.scss";

// The result lines under the summary, plain bullets. `kept` is each one's lines
// in the PDF.
export function ResultLines({
  lines,
  kept,
}: {
  readonly lines: readonly string[];
  readonly kept: readonly (readonly string[])[] | undefined;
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
            <PlainLines lines={kept?.[index]} text={line} />
          </ResumeText>
        </li>
      ))}
    </ul>
  );
}
