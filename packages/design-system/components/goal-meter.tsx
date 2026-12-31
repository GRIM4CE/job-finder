import { joinClassNames } from "./class-names.ts";
import styles from "./goal-meter.module.scss";

export type GoalMeterProps = {
  // The units reached; a number above the goal fills every segment.
  readonly value: number;
  // One segment for each unit of the goal.
  readonly goal: number;
  // Names the meter for a screen reader.
  readonly label: string;
  // The value in words, such as "6 of 10 applications sent".
  readonly valueText: string;
  readonly className?: string;
};

// className is for the screen's layout only.
export function GoalMeter({
  value,
  goal,
  label,
  valueText,
  className,
}: GoalMeterProps) {
  const filledCount = Math.min(Math.max(value, 0), goal);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={filledCount}
      aria-valuetext={valueText}
      className={joinClassNames(styles.meter, className)}
    >
      {Array.from({ length: goal }, (_unused, index) => (
        <div
          key={index}
          className={joinClassNames(
            styles.segment,
            index < filledCount ? styles.filled : undefined,
          )}
        />
      ))}
    </div>
  );
}
