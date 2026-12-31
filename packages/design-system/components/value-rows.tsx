import type { ReactNode } from "react";
import { joinClassNames } from "./class-names.ts";
import { Text } from "./text.tsx";
import styles from "./value-rows.module.scss";

export type ValueRowsProps = {
  // For the screen's layout only.
  readonly className?: string;
  readonly children: ReactNode;
};

export function ValueRows({ className, children }: ValueRowsProps) {
  return <dl className={joinClassNames(styles.rows, className)}>{children}</dl>;
}

export type ValueRowProps = {
  // Words, or a link with them.
  readonly name: ReactNode;
  // The value goes under the name, at the left, across the row's full width.
  readonly isStacked?: boolean;
  readonly children: ReactNode;
};

// The name at the left, and the value, in whatever look it needs, at the right
// unless the row is stacked.
export function ValueRow({ name, isStacked, children }: ValueRowProps) {
  return (
    <div
      className={joinClassNames(
        styles.row,
        isStacked === true ? styles.stacked : undefined,
      )}
    >
      <dt>
        <Text as="span" variant="small-body">
          {name}
        </Text>
      </dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  );
}
