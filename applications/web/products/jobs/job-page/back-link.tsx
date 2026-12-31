import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { ListReturnLink } from "../views/list-place";
import { viewName } from "../views/jobs-views";
import { viewAddress } from "../views/page-number";
import styles from "./job-page.module.scss";

export function BackLink({
  view,
  page,
  sort,
}: {
  readonly view: JobsView;
  readonly page: number;
  readonly sort: JobsSort;
}) {
  return (
    <Text as="p" variant="hint" className={styles.back}>
      <Link
        as={ListReturnLink}
        variant="navigation"
        href={viewAddress(view, page, sort)}
      >
        {`Back to ${viewName(view)}`}
      </Link>
    </Text>
  );
}
