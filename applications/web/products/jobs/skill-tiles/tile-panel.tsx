import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { type ReactNode, useId } from "react";
import styles from "./skill-tiles.module.scss";

type TilePanelProps = {
  readonly id: string;
  readonly name: string;
  // Under the name.
  readonly line?: string;
  // Stands before Close. It is given the id of the name, to be described by.
  readonly action?: (nameId: string) => ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
};

// The name and what stands under it, and at the right the action and Close.
function PanelHead({
  headingId,
  name,
  line,
  action,
  onClose,
}: Pick<TilePanelProps, "name" | "line" | "action" | "onClose"> & {
  readonly headingId: string;
}) {
  return (
    <div className={styles.panelHead}>
      <div className={styles.panelName}>
        <Text
          as="h3"
          variant="section-heading"
          id={headingId}
          className={styles.words}
        >
          {name}
        </Text>
        {line === undefined ? null : (
          <Text as="p" variant="small-body" className={styles.words}>
            {line}
          </Text>
        )}
      </div>
      <div className={styles.panelActions}>
        {action?.(headingId)}
        <Button variant="text" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

// What a pressed tile opens under its row.
export function TilePanel({ id, children, ...head }: TilePanelProps) {
  const headingId = useId();
  return (
    <Card
      as="section"
      id={id}
      className={styles.panel}
      aria-labelledby={headingId}
    >
      <PanelHead headingId={headingId} {...head} />
      {children}
    </Card>
  );
}

// One part of a panel, under a small label.
export function PanelPart({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <Text as="p" variant="hint" className={styles.words}>
        {label}
      </Text>
      {children}
    </div>
  );
}
