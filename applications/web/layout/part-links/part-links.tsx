import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { ScrollingRow } from "@job-finder/design-system/scrolling-row-links";
import type { ReactNode } from "react";
import { NavigationDivider } from "../navigation-divider";
import { RouteLink } from "../route-link";
import styles from "./part-links.module.scss";

export type PartLink = {
  readonly id: string;
  readonly name: string;
  // Beside the name. Left out, the name stands alone.
  readonly count?: number | string;
  readonly href: string;
  readonly isCurrent: boolean;
  // A divider above it, in the laptop's list only.
  readonly hasDividerBefore?: boolean;
};

type PartLinksProps = {
  readonly label: string;
  readonly parts: readonly PartLink[];
};

// The laptop's card.
function PartList({ label, parts }: PartLinksProps) {
  return (
    <nav aria-label={label} className={styles.side}>
      <Card as="div" className={styles.card}>
        <ul className={styles.list}>
          {parts.map((part) => (
            <li key={part.id}>
              {part.hasDividerBefore ? <NavigationDivider /> : undefined}
              <Link
                as={RouteLink}
                variant="item"
                className={styles.item}
                href={part.href}
                isCurrent={part.isCurrent}
                shouldScroll={false}
              >
                <span>{part.name}</span> <span>{part.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </nav>
  );
}

// The phone's row, which scrolls sideways on its own.
function PartRow({ label, parts }: PartLinksProps) {
  return (
    <ScrollingRow label={label} className={styles.row}>
      {parts.map((part) => (
        <Link
          key={part.id}
          as={RouteLink}
          variant="chip"
          href={part.href}
          isCurrent={part.isCurrent}
          shouldScroll={false}
        >
          {part.name} {part.count}
        </Link>
      ))}
    </ScrollingRow>
  );
}

// The parts of one page, as a list at the left of a laptop and as chips on a
// phone.
export function PartLinks(props: PartLinksProps) {
  return (
    <>
      <PartList {...props} />
      <PartRow {...props} />
    </>
  );
}

// The links and then the part's content, side by side on a laptop.
export function PartColumns({ children }: { readonly children: ReactNode }) {
  return <div className={styles.columns}>{children}</div>;
}
