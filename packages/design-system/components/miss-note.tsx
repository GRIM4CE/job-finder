import type { ReactNode } from "react";
import styles from "./miss-note.module.scss";
import { Text } from "./text.tsx";

// What is said against one line of a built resume, in a box the screen puts
// under it: who says it, its kind or day, and the words (record 0151). `action`
// stands at the right of that row.
export function MissNote({
  label,
  detail,
  action,
  children,
}: {
  readonly label: string;
  readonly detail: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className={styles.note}>
      <div className={styles.top}>
        <Text as="span" variant="status-bad">
          {label}
        </Text>
        <Text as="span" variant="hint">
          {detail}
        </Text>
        {action === undefined ? null : (
          <div className={styles.action}>{action}</div>
        )}
      </div>
      <Text as="p" variant="small-body" className={styles.words}>
        {children}
      </Text>
    </div>
  );
}
