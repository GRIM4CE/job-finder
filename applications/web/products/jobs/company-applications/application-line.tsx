import {
  listCompanyApplications,
  listEndedApplications,
  type CompanyApplication,
} from "@job-finder/database/company-application-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import type { ReactNode } from "react";
import { RouteLink } from "../../../layout/route-link";
import { jobAddress } from "../views/page-number";
import { applicationLineWords, postedAgainText } from "./application-line-text";
import styles from "./company-applications.module.scss";

// The title comes from an email: text only (record 0004).
export function ApplicationLine({
  application,
  now,
  timeZone,
}: {
  readonly application: Pick<
    CompanyApplication,
    "posting_id" | "title" | "applied_at"
  >;
  readonly now: Date;
  readonly timeZone: string;
}) {
  const { lead, trail } = applicationLineWords(
    application.applied_at,
    now,
    timeZone,
  );
  return (
    <Text as="p" variant="faint-note" className={styles.line}>
      {`${lead} `}
      <Link
        as={RouteLink}
        variant="inherited"
        href={jobAddress(application.posting_id)}
        className={styles.link}
      >
        {application.title}
      </Link>
      {` ${trail}`}
    </Text>
  );
}

function PostedAgainLine({
  application,
  timeZone,
}: {
  readonly application: Pick<
    CompanyApplication,
    "status" | "applied_at" | "status_event_at"
  >;
  readonly timeZone: string;
}) {
  return (
    <Text as="p" variant="faint-note" className={styles.line}>
      {postedAgainText(application, timeZone)}
    </Text>
  );
}

// The lines on a card of Search: the application that ended last at this key,
// then the first live application at the company, or nothing.
export function applicationLineFor(
  postingId: number,
  now: Date,
  timeZone: string,
): ReactNode {
  const database = getSharedDatabase(process.env);
  const ended = listEndedApplications(database, postingId).at(0);
  const live = listCompanyApplications(database, postingId).at(0);
  if (ended === undefined && live === undefined) {
    return undefined;
  }
  return (
    <div className={styles.lines}>
      {ended === undefined ? null : (
        <PostedAgainLine application={ended} timeZone={timeZone} />
      )}
      {live === undefined ? null : (
        <ApplicationLine application={live} now={now} timeZone={timeZone} />
      )}
    </div>
  );
}
