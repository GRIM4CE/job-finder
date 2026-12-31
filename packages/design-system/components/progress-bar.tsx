import { joinClassNames } from "./class-names.ts";
import styles from "./progress-bar.module.scss";

export type ProgressBarProps = {
  readonly value: number;
  readonly max: number;
  // Names the bar for a screen reader.
  readonly label: string;
  // The value in words, such as "$18.40 of $55.00".
  readonly valueText: string;
  readonly className?: string;
};

const PERCENT = 100;

// className is for the screen's layout only.
export function ProgressBar({
  value,
  max,
  label,
  valueText,
  className,
}: ProgressBarProps) {
  const share = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      aria-valuetext={valueText}
      className={joinClassNames(styles.track, className)}
    >
      <div
        className={styles.fill}
        style={{ width: `${String(share * PERCENT)}%` }}
      />
    </div>
  );
}
