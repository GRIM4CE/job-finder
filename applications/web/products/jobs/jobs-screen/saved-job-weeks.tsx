import type { JobsSort } from "@job-finder/database/posting-queries";
import type { SavedJobWithPosting } from "@job-finder/database/saved-job-queries";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import type { ReactNode } from "react";
import { groupByWeek, weekLabelText } from "../views/job-weeks";
import styles from "./jobs-page.module.scss";

type SavedJobWeeksProps = {
  readonly savedJobs: readonly SavedJobWithPosting[];
  readonly sort: JobsSort;
  readonly renderCard: (savedJob: SavedJobWithPosting) => ReactNode;
};

// The sort by score has no weeks: it puts the best job first, whatever its date.
export function SavedJobWeeks({
  savedJobs,
  sort,
  renderCard,
}: SavedJobWeeksProps) {
  if (sort === "score") {
    return <ul className={styles.list}>{savedJobs.map(renderCard)}</ul>;
  }
  return groupByWeek(
    savedJobs,
    (savedJob) => savedJob.status_event_at,
    serverTimeZone(),
  ).map((week) => {
    const labelId = `week-${week.start}`;
    return (
      <div key={week.start} className={styles.week}>
        <Text
          as="p"
          variant="strong-hint"
          id={labelId}
          className={styles.weekLabel}
        >
          {weekLabelText(week.start)}
        </Text>
        <ul className={styles.list} aria-labelledby={labelId}>
          {week.jobs.map(renderCard)}
        </ul>
      </div>
    );
  });
}
