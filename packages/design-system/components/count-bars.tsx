import { joinClassNames } from "./class-names.ts";
import styles from "./count-bars.module.scss";
import { Text } from "./text.tsx";

export type CountBarRow = {
  readonly label: string;
  readonly count: number;
  // The count as a share of the whole, such as "73%". Left out where shares
  // are not shown.
  readonly shareText?: string;
  readonly isStrong: boolean;
};

export type CountBarsProps = {
  readonly rows: readonly CountBarRow[];
  readonly className?: string;
};

const PERCENT = 100;

// Every bar starts at the same baseline and is as long as its count is
// against the largest count of the rows. className is for the screen's layout
// only.
export function CountBars({ rows, className }: CountBarsProps) {
  const largest = Math.max(0, ...rows.map((row) => row.count));
  return (
    <ul className={joinClassNames(styles.rows, className)}>
      {rows.map((row) => (
        <li key={row.label} className={styles.row}>
          <Text as="span" variant="small-body">
            {row.label}
          </Text>
          <span aria-hidden="true" className={styles.track}>
            {row.count > 0 ? (
              <span
                className={row.isStrong ? styles.strongBar : styles.bar}
                style={{ width: `${String((row.count / largest) * PERCENT)}%` }}
              />
            ) : undefined}
          </span>
          <Text as="span" variant="strong-small-body" className={styles.count}>
            {String(row.count)}
          </Text>
          {row.shareText === undefined ? undefined : (
            <Text as="span" variant="small-muted" className={styles.share}>
              {row.shareText}
            </Text>
          )}
        </li>
      ))}
    </ul>
  );
}
