import type { ReactNode } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./miss-note.module.scss";
import { Text } from "./text.tsx";

// The app's own note is not feedback: it has another color, and no kind, day or
// action.
type MissNoteProps = {
  readonly label: string;
  readonly children: ReactNode;
} & (
  | {
      readonly variant?: never;
      readonly detail: string;
      readonly action?: ReactNode;
    }
  | {
      readonly variant: "app";
      readonly detail?: never;
      readonly action?: never;
    }
);

// What is said about a part of a built resume, in a box the screen puts under
// it: who says it, its kind or day, and the words. `action` stands at the right
// of that row.
export function MissNote({
  variant,
  label,
  detail,
  action,
  children,
}: MissNoteProps) {
  const isApplication = variant === "app";
  return (
    <div
      className={joinClassNames(
        styles.note,
        isApplication ? styles.app : undefined,
      )}
    >
      <div className={styles.top}>
        <Text
          as="span"
          variant={isApplication ? "strong-small-body" : "status-bad"}
        >
          {label}
        </Text>
        {detail === undefined ? null : (
          <Text as="span" variant="hint">
            {detail}
          </Text>
        )}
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
