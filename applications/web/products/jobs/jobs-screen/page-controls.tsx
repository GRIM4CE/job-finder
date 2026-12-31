import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import { viewAddress } from "../views/page-number";
import styles from "./page-controls.module.scss";

type PageControlsProps = {
  readonly view: JobsView;
  readonly page: number;
  readonly pageCount: number;
  readonly sort: JobsSort;
};

function StepLink({ href, name }: { href: string; name: string }) {
  return (
    <Link
      as={RouteLink}
      variant="navigation"
      className={styles.link}
      href={href}
    >
      {name}
    </Link>
  );
}

// A missing link leaves its cell empty, so "Page 2 of 5" stays in the middle.
export function PageControls({
  view,
  page,
  pageCount,
  sort,
}: PageControlsProps) {
  if (pageCount <= 1) {
    return null;
  }
  return (
    <nav aria-label="Pages" className={styles.controls}>
      <Text as="span" variant="small-body" className={styles.previous}>
        {page > 1 ? (
          <StepLink href={viewAddress(view, page - 1, sort)} name="Previous" />
        ) : null}
      </Text>
      <Text as="span" variant="small-body">
        {`Page ${String(page)} of ${String(pageCount)}`}
      </Text>
      <Text as="span" variant="small-body" className={styles.next}>
        {page < pageCount ? (
          <StepLink href={viewAddress(view, page + 1, sort)} name="Next" />
        ) : null}
      </Text>
    </nav>
  );
}
