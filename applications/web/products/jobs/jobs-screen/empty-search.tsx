import type { ReactNode } from "react";
import type {
  JobsView,
  ViewCounts,
} from "@job-finder/database/saved-job-queries";
import type { SearchSwitches } from "@job-finder/database/search-setting-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { Text } from "@job-finder/design-system/text";
import styles from "./jobs-page.module.scss";

// With a switch on, a Search that shows nothing is not a first run: the icon
// that turns it off must stay in reach. The mail account is looked up last.
export function isFirstRunSearch(
  view: JobsView,
  counts: ViewCounts,
  { isHidingAgencies, isHidingContracts }: SearchSwitches,
  hasMailAccount: () => boolean,
): boolean {
  return (
    !isHidingAgencies &&
    !isHidingContracts &&
    view === "new" &&
    Object.values(counts).every((count) => count === 0) &&
    !hasMailAccount()
  );
}

export function EmptyJobs() {
  return (
    <PageArea>
      <section className={styles.middleMessage} aria-labelledby="no-postings">
        <Text as="h2" variant="heading" id="no-postings">
          No postings yet
        </Text>
        <Text as="p" variant="muted" className={styles.firstRunText}>
          Postings appear here after Gmail is connected and an alert email
          arrives.
        </Text>
      </section>
    </PageArea>
  );
}

// A line for each switch that is on, under an empty list.
export function HiddenLines({
  isHidingAgencies,
  isHidingContracts,
}: SearchSwitches) {
  return (
    <>
      {isHidingAgencies ? (
        <Text as="p" variant="muted">
          Jobs from agencies are hidden.
        </Text>
      ) : undefined}
      {isHidingContracts ? (
        <Text as="p" variant="muted">
          Contract jobs are hidden.
        </Text>
      ) : undefined}
    </>
  );
}

export function NoNewJobs({
  mailSentence,
  switches,
}: {
  mailSentence: ReactNode;
  switches: SearchSwitches;
}) {
  return (
    <section className={styles.middleMessage} aria-labelledby="no-new-jobs">
      <Text as="h2" variant="heading" id="no-new-jobs">
        No new jobs
      </Text>
      {mailSentence}
      <HiddenLines {...switches} />
    </section>
  );
}
