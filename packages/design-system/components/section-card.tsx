import { type ReactNode, useId } from "react";
import { Card } from "./card.tsx";
import { joinClassNames } from "./class-names.ts";
import styles from "./section-card.module.scss";
import { Text } from "./text.tsx";

type SectionCardProps = {
  readonly heading: string;
  readonly children: ReactNode;
  // At the right of the heading, such as a count or a button.
  readonly headingAside?: ReactNode;
  // For the screen's layout only.
  readonly className?: string;
};

export function SectionCard({
  heading,
  children,
  headingAside,
  className,
}: SectionCardProps) {
  const headingId = useId();
  const title = (
    <Text
      as="h2"
      variant="section-heading"
      id={headingId}
      className={styles.heading}
    >
      {heading}
    </Text>
  );
  return (
    <Card
      as="section"
      aria-labelledby={headingId}
      className={joinClassNames(styles.card, className)}
    >
      {headingAside === undefined ? (
        title
      ) : (
        <div className={styles.head}>
          {title}
          {headingAside}
        </div>
      )}
      {children}
    </Card>
  );
}
