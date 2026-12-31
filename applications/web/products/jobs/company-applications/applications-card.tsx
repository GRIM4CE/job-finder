import type { CompanyApplication } from "@job-finder/database/company-application-queries";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { moveLinesOf } from "../posting-details/move-lines";
import { jobAddress } from "../views/page-number";
import styles from "./company-applications.module.scss";

function ApplicationEntry({
  application,
  now,
  timeZone,
}: {
  readonly application: CompanyApplication;
  readonly now: Date;
  readonly timeZone: string;
}) {
  return (
    <li className={styles.application}>
      <Text as="span" variant="small-body">
        <Link
          as={RouteLink}
          variant="navigation"
          href={jobAddress(application.posting_id)}
        >
          {application.title}
        </Link>
      </Text>
      {moveLinesOf(application, now, timeZone).map((line) => (
        <Text
          key={line.text}
          as="span"
          variant={line.variant}
          className={styles.moveLine}
        >
          {line.text}
        </Text>
      ))}
    </li>
  );
}

// No application, no card. Titles come from emails: text only (record 0004).
export function CompanyApplicationsCard({
  applications,
}: {
  readonly applications: readonly CompanyApplication[];
}) {
  if (applications.length === 0) {
    return null;
  }
  const now = new Date();
  const timeZone = serverTimeZone();
  return (
    <Card className={styles.card} aria-labelledby="job-applied-here">
      <Text
        as="h2"
        variant="section-heading"
        id="job-applied-here"
        className={styles.heading}
      >
        You applied here
      </Text>
      <ul className={styles.list}>
        {applications.map((application) => (
          <ApplicationEntry
            key={application.posting_id}
            application={application}
            now={now}
            timeZone={timeZone}
          />
        ))}
      </ul>
    </Card>
  );
}
