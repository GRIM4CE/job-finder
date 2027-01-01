import type { JobDetails } from "@job-finder/database/job-details-queries";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { isFilled } from "@job-finder/utilities/text-checks";
import type { ReactNode } from "react";
import { RouteLink } from "../../../layout/route-link";
import { AgencySelect } from "../agency-choice/agency-select";
import type { FoundOn } from "../posting-details/alert-site";
import { postingTimeRow, shownIndustry } from "../posting-details/posting-text";
import styles from "./job-page.module.scss";
import { payTextOf } from "./pay-text";

const NOT_STATED_TEXT = "Not stated";

// A row has text, or a control in its place.
type FactRow = {
  readonly name: string;
  readonly text?: string;
  readonly control?: ReactNode;
};

// Where the job was found, and the way to replace its posting. No href: the
// page has Replace elsewhere.
export type ReplaceRow = {
  readonly siteName: string | undefined;
  readonly href: string | undefined;
};

// An unread job's card has Add link, so its Details have no link.
export function replaceRowOf(
  foundOn: FoundOn | undefined,
  isUnreadJob: boolean,
  replaceHref: string,
): ReplaceRow | undefined {
  return foundOn === undefined
    ? undefined
    : { ...foundOn, href: isUnreadJob ? undefined : replaceHref };
}

type JobFactsProps = {
  readonly job: JobDetails;
  readonly now: Date;
  readonly timeZone: string;
  // Undefined for a saved job.
  readonly replaceRow: ReplaceRow | undefined;
};

// A job whose listing was not read has no pay or industry and always reads
// Seen: its posted time would come from the listing.
function rowsOf({
  job,
  now,
  timeZone,
  replaceRow,
}: JobFactsProps): readonly FactRow[] {
  const isRead = job.read_status === "read";
  const time = postingTimeRow(
    isRead ? job : { ...job, posted_at: null },
    now,
    timeZone,
  );
  const rows: FactRow[] = [];
  if (isRead) {
    rows.push({ name: "Pay", text: payTextOf(job) ?? NOT_STATED_TEXT });
  }
  rows.push({
    name: "Location",
    text: isFilled(job.location) ? job.location : NOT_STATED_TEXT,
  });
  // Passed as false for every job: an agency's page keeps this row.
  const industry = shownIndustry(job.company_label, job.industry, false);
  if (isRead && industry !== undefined) {
    rows.push({ name: "Industry", text: industry });
  }
  rows.push({
    name: "Agency",
    control: <AgencySelect postingId={job.id} isAgency={job.is_agency === 1} />,
  });
  rows.push(time);
  if (replaceRow?.siteName !== undefined) {
    rows.push({ name: "Found on", text: replaceRow.siteName });
  }
  return rows;
}

// On a line of its own under the rows.
function UpdateLink({ href }: { readonly href: string }) {
  return (
    <Text as="p" variant="small-body" className={styles.updateLine}>
      <Link as={RouteLink} variant="navigation" href={href}>
        {"Update to the company's posting"}
      </Link>
    </Text>
  );
}

// Every value comes from an email or a listing: text only.
export function JobFactsDetails(props: JobFactsProps) {
  const replaceHref = props.replaceRow?.href;
  return (
    <Card className={styles.card} aria-labelledby="job-details">
      <Text
        as="h2"
        variant="section-heading"
        id="job-details"
        className={styles.cardHeading}
      >
        Details
      </Text>
      <dl className={styles.facts}>
        {rowsOf(props).map((row) => (
          <div key={row.name} className={styles.fact}>
            <dt>
              <Text as="span" variant="hint">
                {row.name}
              </Text>
            </dt>
            <dd className={styles.factValue}>
              {row.control ?? (
                <Text as="span" variant="small-body">
                  {row.text}
                </Text>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {replaceHref === undefined ? null : <UpdateLink href={replaceHref} />}
    </Card>
  );
}
