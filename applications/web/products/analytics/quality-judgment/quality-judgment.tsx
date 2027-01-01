import { Text } from "@job-finder/design-system/text";
import styles from "./quality-judgment.module.scss";

type QualityJudgmentProps = {
  // The lines in bold, and whether they warn.
  readonly verdicts: readonly string[];
  readonly isWarning: boolean;
  readonly detail: string;
};

// What a card of App quality says first, over its numbers.
export function QualityJudgment({
  verdicts,
  isWarning,
  detail,
}: QualityJudgmentProps) {
  return (
    <div className={styles.judgment}>
      {verdicts.map((verdict) => (
        <Text
          key={verdict}
          as="p"
          variant={isWarning ? "status-bad" : "strong-small-body"}
          className={styles.line}
        >
          {verdict}
        </Text>
      ))}
      <Text as="p" variant="small-body" className={styles.line}>
        {detail}
      </Text>
    </div>
  );
}
