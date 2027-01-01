import type { JobDetails } from "@job-finder/database/job-details-queries";
import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { AddLink } from "../replace-posting/add-link";
import type { GivenListing } from "../replace-posting/replace-forms";
import styles from "./job-page.module.scss";
import { retryListingRead } from "./retry-listing-read-action";
import type { UnreadPosting } from "./unread-posting-content";
import cardStyles from "../posting-details/posting-card.module.scss";

type UnreadPostingCardProps = {
  readonly job: Pick<JobDetails, "id" | "title" | "company">;
  readonly unread: UnreadPosting;
  readonly listing: GivenListing | undefined;
};

function RetryRow({ postingId }: { readonly postingId: number }) {
  return (
    <div className={styles.unreadActions}>
      <form action={retryListingRead} className={cardStyles.formless}>
        <input type="hidden" name="postingId" value={postingId} />
        <Button variant="secondary" type="submit">
          Retry
        </Button>
      </form>
    </div>
  );
}

export function UnreadPostingCard({
  job,
  unread,
  listing,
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
        {unread.hasAddLink ? (
          <>
            {" "}
            <AddLink
              variant="text"
              job={{ id: job.id, title: job.title, company: job.company }}
              listing={listing}
            />
          </>
        ) : null}
      </Text>
      {unread.hasRetry ? <RetryRow postingId={job.id} /> : null}
    </Card>
  );
}
