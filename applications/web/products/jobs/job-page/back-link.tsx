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
}: {
  readonly view: JobsView;
  readonly page: number;
}) {
  return (
    <Text as="p" variant="hint" className={styles.back}>
      <Link
        as={ListReturnLink}
        variant="navigation"
        href={viewAddress(view, page)}
      >
        {`Back to ${viewName(view)}`}
      </Link>
    </Text>
  );
}
