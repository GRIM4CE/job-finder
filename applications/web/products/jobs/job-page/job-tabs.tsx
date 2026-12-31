import type { JobDetails } from "@job-finder/database/job-details-queries";
import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { Link } from "@job-finder/design-system/link";
import { ScrollingRow } from "@job-finder/design-system/scrolling-row-links";
import { isFilled } from "@job-finder/utilities/text-checks";
import type { ReactNode } from "react";
import { RouteLink } from "../../../layout/route-link";
import { jobAddress } from "../views/page-number";
import styles from "./job-page.module.scss";
import { TabsInView } from "./tabs-in-view";

export type JobTab = "overview" | "description" | "resume";

// Every tab there is. Which of them a job has is `jobTabsOf`; a tab outside
// that list is Overview when the page reads it.
export const JOB_TABS: readonly JobTab[] = [
  "overview",
  "description",
  "resume",
];

// A job whose listing was not read has no tabs. Resume is for a saved job with
// a description.
export function jobTabsOf(
  job: Pick<JobDetails, "read_status" | "description" | "savedJob">,
): readonly JobTab[] {
  if (job.read_status !== "read") {
    return [];
  }
  return job.savedJob !== undefined && isFilled(job.description)
    ? JOB_TABS
    : JOB_TABS.filter((tab) => tab !== "resume");
}

const TAB_NAMES: Readonly<Record<JobTab, string>> = {
  overview: "Overview",
  description: "Description",
  resume: "Resume",
};

// The Resume tab's earlier name, which an address may still have.
const EARLIER_RESUME_TAB = "application";

// A missing or unknown tab, or one the job does not have, is Overview.
export function readJobTab(
  value: string | string[] | undefined,
  tabs: readonly JobTab[],
): JobTab {
  const wanted = value === EARLIER_RESUME_TAB ? "resume" : value;
  return tabs.find((tab) => tab === wanted) ?? "overview";
}

type JobTabsProps = {
  readonly postingId: number;
  readonly tabs: readonly JobTab[];
  readonly current: JobTab;
  // Those of the view the job was opened from; they stay in each address.
  readonly openedFrom: JobsView | undefined;
  readonly page: number;
  readonly sort: JobsSort;
  // The resume stands alone, so a phone has no tabs.
  readonly isNavHiddenOnPhone: boolean;
  readonly children: ReactNode;
};

// The links keep the page where it is: TabsInView moves it to the tabs when it
// is scrolled past them.
export function JobTabs({
  postingId,
  tabs,
  current,
  openedFrom,
  page,
  sort,
  isNavHiddenOnPhone,
  children,
}: JobTabsProps) {
  const navigationClassName = isNavHiddenOnPhone
    ? `${styles.tabs} ${styles.hiddenOnPhone}`
    : styles.tabs;
  return (
    <TabsInView current={current} className={styles.tabsArea}>
      <ScrollingRow label="Job details" className={navigationClassName}>
        {tabs.map((tab) => (
          <Link
            key={tab}
            as={RouteLink}
            variant="chip"
            href={jobAddress(postingId, page, tab, sort, openedFrom)}
            isCurrent={tab === current}
            shouldScroll={false}
          >
            {TAB_NAMES[tab]}
          </Link>
        ))}
      </ScrollingRow>
      {children}
    </TabsInView>
  );
}
