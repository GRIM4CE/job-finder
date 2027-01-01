import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { isFilled } from "@job-finder/utilities/text-checks";
import { RouteLink } from "../../../layout/route-link";
import { ScoreBadge } from "../score-badge/score-badge";
import { jobAddress } from "../views/page-number";
import type { CompanyJobRow } from "./company-jobs-words";
import styles from "./company-jobs.module.scss";

// A dismissed job and a filtered one have no page to link to.
export type CompanyJobEntry = CompanyJobRow & { readonly hasPage: boolean };

function Entry({ job }: { readonly job: CompanyJobEntry }) {
  return (
    <li className={styles.job}>
      <div className={styles.words}>
        <Text as="p" variant="strong-small-body" className={styles.title}>
          {job.hasPage ? (
            <Link as={RouteLink} variant="inherited" href={jobAddress(job.id)}>
              {job.title}
            </Link>
          ) : (
            job.title
          )}
        </Text>
        {isFilled(job.location) ? (
          <Text as="p" variant="hint" className={styles.location}>
            {job.location}
          </Text>
        ) : null}
      </div>
      <div className={styles.standing}>
        <Text as="span" variant="hint">
          {job.stateText}
        </Text>
        <ScoreBadge
          canDo={job.can_do}
          wantIt={job.want_it}
          worthApplying={job.worth_applying}
        />
      </div>
    </li>
  );
}

// No other scored job, no card. Titles and places come from emails and boards:
// text only.
export function CompanyJobsCard({
  company,
  jobs,
}: {
  readonly company: string;
  readonly jobs: readonly CompanyJobEntry[];
}) {
  if (jobs.length === 0) {
    return null;
  }
  return (
    <Card className={styles.card} aria-labelledby="job-company-jobs">
      <Text
        as="h2"
        variant="section-heading"
        id="job-company-jobs"
        className={styles.heading}
      >
        {`Other jobs from ${company}`}
      </Text>
      <ul className={styles.list}>
        {jobs.map((job) => (
          <Entry key={job.id} job={job} />
        ))}
      </ul>
    </Card>
  );
}
