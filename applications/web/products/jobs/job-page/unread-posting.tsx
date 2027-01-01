import type { BoardFitRow } from "@job-finder/database/board-fit-queries";
import type { JobDetails } from "@job-finder/database/job-details-queries";
import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { BoardFitsCard } from "../board-fits/board-fits-card";
import { boardFitsContentOf } from "../board-fits/board-fits-words";
import { AddLink } from "../replace-posting/add-link";
import {
  CompanyJobsCard,
  type CompanyJobEntry,
} from "../company-jobs/company-jobs-card";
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

function SearchLine({ address }: { readonly address: string }) {
  return (
    <Text as="p" variant="hint" className={styles.searchLine}>
      <Link
        variant="navigation"
        href={address}
        target="_blank"
        rel="noopener noreferrer"
      >
        Search the web for this job
      </Link>
    </Text>
  );
}

function UnreadPostingCard({ job, unread, listing }: UnreadPostingCardProps) {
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
      <SearchLine address={unread.searchAddress} />
      {unread.hasRetry ? <RetryRow postingId={job.id} /> : null}
    </Card>
  );
}

// What is known at an unread job's company.
export type UnreadCompanyJobs = {
  readonly fitsOnBoard: readonly BoardFitRow[];
  readonly scored: readonly CompanyJobEntry[];
};

type UnreadCardsProps = UnreadPostingCardProps & {
  readonly job: Pick<JobDetails, "savedJob">;
  readonly companyJobs: UnreadCompanyJobs;
};

// In place of the summary of a job that was not read: why not, under it the jobs
// on the company's board that fit it, and then the other jobs at its company.
export function UnreadCards({ companyJobs, ...card }: UnreadCardsProps) {
  const fits = boardFitsContentOf(
    companyJobs.fitsOnBoard,
    card.listing,
    new Date(),
    serverTimeZone(),
  );
  return (
    <div className={styles.unreadCards}>
      <UnreadPostingCard {...card} />
      {fits === undefined ? null : (
        <BoardFitsCard
          postingId={card.job.id}
          content={fits}
          canRead={card.job.savedJob === undefined}
        />
      )}
      <CompanyJobsCard company={card.job.company} jobs={companyJobs.scored} />
    </div>
  );
}
