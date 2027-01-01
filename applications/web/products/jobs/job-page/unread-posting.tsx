import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import styles from "./job-page.module.scss";
import { retryListingRead } from "./retry-listing-read-action";
import type { UnreadPosting } from "./unread-posting-content";
import cardStyles from "../posting-details/posting-card.module.scss";

type UnreadPostingCardProps = {
  readonly postingId: number;
  readonly unread: UnreadPosting;
  readonly replaceHref: string;
};

export function UnreadPostingCard({
  postingId,
  unread,
  replaceHref,
}: UnreadPostingCardProps) {
  return (
    <Card className={styles.card} aria-labelledby="unread-posting">
      <Text
        as="h2"
        variant="section-heading"
        id="unread-posting"
        className={styles.cardHeading}
      >
        {unread.heading}
      </Text>
      <Text as="p" variant="body-bad" className={styles.cardText}>
        {unread.text}
      </Text>
      {unread.hasRetry || unread.hasReplace ? (
        <div className={styles.unreadActions}>
          {unread.hasRetry ? (
            <form action={retryListingRead} className={cardStyles.formless}>
              <input type="hidden" name="postingId" value={postingId} />
              <Button variant="secondary" type="submit">
                Retry
              </Button>
            </form>
          ) : null}
          {unread.hasReplace ? (
            <Link as={RouteLink} variant="secondary-button" href={replaceHref}>
              Replace
            </Link>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
