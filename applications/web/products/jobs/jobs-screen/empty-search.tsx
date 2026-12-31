import type { ReactNode } from "react";
import { PageArea } from "@job-finder/design-system/page-area";
import { Text } from "@job-finder/design-system/text";
import styles from "./jobs-page.module.scss";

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

export function AgenciesHiddenLine() {
  return (
    <Text as="p" variant="muted">
      Jobs from agencies are hidden.
    </Text>
  );
}

export function NoNewJobs({
  mailSentence,
  isHidingAgencies,
}: {
  mailSentence: ReactNode;
  isHidingAgencies: boolean;
}) {
  return (
    <section className={styles.middleMessage} aria-labelledby="no-new-jobs">
      <Text as="h2" variant="heading" id="no-new-jobs">
        No new jobs
      </Text>
      {mailSentence}
      {isHidingAgencies ? <AgenciesHiddenLine /> : undefined}
    </section>
  );
}
