"use client";

import { Button } from "@job-finder/design-system/button";
import { Chip } from "@job-finder/design-system/chip";
import { Text } from "@job-finder/design-system/text";
import { type ReactNode, useEffect, useId, useRef } from "react";
import styles from "./technology-rules.module.scss";

// Two technologies and what the row says of them.
export type RuleRow = {
  readonly id: number;
  readonly first: string;
  readonly between: string;
  readonly second: string;
  readonly after?: string;
};

type RemoveAction = (formData: FormData) => Promise<void>;

// A removed row takes its button with it, so the focus goes to the row that
// took its place, then the one above, then the add row's first field. Never to
// a Remove button: a second press there would remove another.
function useFocusAfterRemove(rows: readonly RuleRow[]) {
  const section = useRef<HTMLDivElement>(null);
  const removed = useRef<{ id: number; place: number }>(undefined);

  useEffect(() => {
    const gone = removed.current;
    if (gone === undefined || rows.some(({ id }) => id === gone.id)) {
      return;
    }
    removed.current = undefined;
    if (document.activeElement === document.body) {
      const place = Math.min(gone.place, rows.length - 1);
      const next =
        section.current?.querySelectorAll("li")[place] ??
        section.current?.querySelector<HTMLElement>(
          'input:not([type="hidden"])',
        );
      next?.focus();
    }
  }, [rows]);

  return { section, removed };
}

function Row({
  row,
  remove,
  onPress,
}: {
  readonly row: RuleRow;
  readonly remove: RemoveAction;
  readonly onPress: () => void;
}) {
  const wordsId = useId();
  const word = (text: string) => (
    <Text as="span" variant="small-body">
      {text}
    </Text>
  );
  return (
    <li className={styles.row} tabIndex={-1}>
      <div id={wordsId} className={styles.words}>
        <Chip variant="technology">{row.first}</Chip>
        {word(row.between)}
        <Chip variant="technology">{row.second}</Chip>
        {row.after === undefined ? undefined : word(row.after)}
      </div>
      <form action={remove} onSubmit={onPress} className={styles.remove}>
        <input type="hidden" name="id" value={row.id} />
        <Button variant="text" type="submit" aria-describedby={wordsId}>
          Remove
        </Button>
      </form>
    </li>
  );
}

// The rules of one list, in the order they were added, each with Remove, and
// the list's add row under them.
export function RuleRows({
  rows,
  remove,
  children,
}: {
  readonly rows: readonly RuleRow[];
  readonly remove: RemoveAction;
  readonly children: ReactNode;
}) {
  const { section, removed } = useFocusAfterRemove(rows);
  return (
    <div ref={section}>
      <ul className={styles.rows}>
        {rows.map((row, place) => (
          <Row
            key={row.id}
            row={row}
            remove={remove}
            onPress={() => {
              removed.current = { id: row.id, place };
            }}
          />
        ))}
      </ul>
      {children}
    </div>
  );
}
