import type { ReactNode } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./miss-note.module.scss";
import { Text } from "./text.tsx";

// The app's own note is not feedback: it has another color, and no kind, day or
// action.
type MissNoteProps = {
  readonly label: string;
} & (
  | {
      readonly variant?: never;
      readonly children: ReactNode;
      readonly items?: never;
      readonly detail: string;
      readonly action?: ReactNode;
    }
  | {
      readonly variant: "app";
      readonly children?: ReactNode;
      // A bulleted list under the words.
      readonly items?: readonly string[];
      readonly detail?: never;
      readonly action?: never;
    }
);

// The box's words, and its list under them.
function Body({
  words,
  items = [],
}: {
  readonly words: ReactNode;
  readonly items: readonly string[] | undefined;
}) {
  return (
    <>
      {words === undefined ? null : (
        <Text as="p" variant="small-body" className={styles.words}>
          {words}
        </Text>
      )}
      {items.length === 0 ? null : (
        <ul className={styles.items}>
          {items.map((item) => (
            <Text as="li" key={item} variant="small-body">
              {item}
            </Text>
          ))}
        </ul>
      )}
    </>
  );
}

// What is said about a part of a built resume, in a box the screen puts under
// it: who says it, its kind or day, and the words. `action` stands at the right
// of that row.
export function MissNote({
  variant,
  label,
  detail,
  action,
  children,
  items,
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
      <Body words={children} items={items} />
    </div>
  );
}
