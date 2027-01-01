import type { JobDetails } from "@job-finder/database/job-details-queries";
import type { OwnerListingRow } from "@job-finder/database/owner-listing-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { Card } from "@job-finder/design-system/card";
import { PageArea } from "@job-finder/design-system/page-area";
import { Text } from "@job-finder/design-system/text";
import { BackLink } from "../job-page/back-link";
import { JobHeader } from "../job-page/job-page";
import { LiveUpdates } from "../live-updates/live-updates";
import type { CardTags } from "../posting-asks/card-tags";
import { jobAddress } from "../views/page-number";
import { LINK_TITLE } from "./link-words";
import { ReadingRefresh } from "./reading-refresh";
import { ReplaceForms } from "./replace-forms";
import styles from "./replace-page.module.scss";

type ReplacePageProps = {
  // Not saved or dismissed, with its listing read or not.
  readonly job: JobDetails;
  readonly view: JobsView;
  // The list the address names. Undefined for a job opened from no list.
  readonly openedFrom: JobsView | undefined;
  readonly page: number;
  readonly tags: CardTags;
  // What the owner last replaced the posting with, or gave a link to.
  readonly ownerListing: OwnerListingRow | undefined;
  // The change mark the page was drawn from.
  readonly seenMark: string;
};

type ReplaceCardProps = Pick<
  ReplacePageProps,
  "job" | "openedFrom" | "page" | "ownerListing"
>;

function ReplaceCard({ ownerListing, ...job }: ReplaceCardProps) {
  return (
    <Card className={styles.card} aria-labelledby="replace-posting">
      <Text
        as="h2"
        variant="section-heading"
        id="replace-posting"
        className={styles.heading}
      >
        {LINK_TITLE}
      </Text>
      <ReplaceForms {...job} listing={ownerListing} />
    </Card>
  );
}

// The route has already checked the session and that the job can be replaced.
export function ReplacePage({
  view,
  tags,
  seenMark,
  ...card
}: ReplacePageProps) {
  const { job, openedFrom, page, ownerListing } = card;
  return (
    <PageArea>
      <BackLink view={view} page={page} />
      <JobHeader
        job={job}
        view={view}
        openedFrom={openedFrom}
        page={page}
        tags={tags}
        history={[]}
        current="overview"
      />
      <ReplaceCard {...card} />
      <ReadingRefresh
        readStatus={ownerListing?.read_status}
        jobAddress={jobAddress(job.id, page, "overview", openedFrom)}
      />
      {/* Only then: a redraw at another time could lose what is being typed. */}
      {ownerListing?.read_status === "waiting" ? (
        <LiveUpdates seenMark={seenMark} />
      ) : null}
    </PageArea>
  );
}
