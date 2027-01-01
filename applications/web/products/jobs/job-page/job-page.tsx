import type { CompanyApplication } from "@job-finder/database/company-application-queries";
import type { JobDetails } from "@job-finder/database/job-details-queries";
import type {
  JobsView,
  SavedJobRow,
  StatusEventRow,
} from "@job-finder/database/saved-job-queries";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { PageArea } from "@job-finder/design-system/page-area";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import type { ComponentProps, ReactNode } from "react";
import { RouteLink } from "../../../layout/route-link";
import styles from "./job-page.module.scss";
import {
  jobAddress,
  openResumeAddress,
  replaceAddress,
} from "../views/page-number";
import { CompanyApplicationsCard } from "../company-applications/applications-card";
import type { CompanyJobEntry } from "../company-jobs/company-jobs-card";
import { AsksCard } from "../posting-asks/asks-card";
import type { AsksState } from "../posting-asks/asks-state";
import type { CardTags } from "../posting-asks/card-tags";
import type { FoundOn } from "../posting-details/alert-site";
import { JobFactsCard } from "../posting-details/job-card";
import { cardDatesOf, type MovedJob } from "../posting-details/move-lines";
import { ScoreArea, scoreNoteOf } from "../score-badge/score-area";
import { cardScoreOf } from "../score-badge/score-state";
import { DescriptionCard } from "./job-description";
import { JobFactsDetails, type ReplaceRow, replaceRowOf } from "./job-facts";
import { HistoryCard, ScoreCard } from "./job-overview";
import { SummaryCard } from "./job-summary";
import { JobTabs, type JobTab, jobTabsOf, readJobTab } from "./job-tabs";
import { BackLink } from "./back-link";
import { PageDecision } from "./page-decision";
import { payTextOf } from "./pay-text";
import { ReturnFields } from "./return-fields";
import { UnreadCards } from "./unread-posting";
import { unreadPostingOf } from "./unread-posting-content";
import type { GivenListing } from "../replace-posting/replace-forms";
import { ResumeTab, type ResumeTabProps } from "../resume-tab/resume-tab";
import { RebuildMemoryProvider } from "../resume-tab/rebuild-link";
import { changeStatusOnPage } from "../status-select/change-status-actions";
import { StatusSelect } from "../status-select/status-select";

type JobPageProps = {
  readonly job: JobDetails;
  // The list the link back names: the one the job was opened from, or else the
  // one it is in now.
  readonly view: JobsView;
  // The list the address names. Undefined for a job opened from no list.
  readonly openedFrom: JobsView | undefined;
  // The page of the view the job was opened from.
  readonly page: number;
  // The `tab` of the address, as it came.
  readonly tab: string | string[] | undefined;
  // Newest first. A job that is not saved has none.
  readonly history: readonly StatusEventRow[];
  // The live applications at the job's company, the latest first, then the ones
  // that ended under the same key, the one that ended last first.
  readonly applications: readonly CompanyApplication[];
  // The other scored jobs at an unread job's company, the newest first. A job
  // that was read has none.
  readonly companyJobs: readonly CompanyJobEntry[];
  // Undefined when there is no "What they ask for" card.
  readonly asks: AsksState | undefined;
  // The instructions of the read in use, as stored.
  readonly instructions: string | null | undefined;
  // The tags of the card at the top.
  readonly tags: CardTags;
  // Undefined for a saved job, whose posting is not replaced.
  readonly foundOn: FoundOn | undefined;
  // The link given for an unread job that is not saved, if one was.
  readonly ownerListing: GivenListing | undefined;
  // Undefined for a job that is not saved.
  readonly resume: ResumeOfPage | undefined;
};

type ResumeOfPage = Omit<ResumeTabProps, "facts" | "openHref" | "tabHref">;

type JobHeaderProps = Omit<
  JobPageProps,
  | "tab"
  | "applications"
  | "companyJobs"
  | "asks"
  | "instructions"
  | "foundOn"
  | "ownerListing"
  | "resume"
> & {
  readonly current: JobTab;
};

function StatusControl({
  job,
  savedJob,
  view,
  openedFrom,
  page,
  current,
}: Omit<JobHeaderProps, "history" | "tags"> & {
  readonly savedJob: SavedJobRow;
}) {
  return (
    <StatusSelect
      savedJobId={savedJob.id}
      postingId={job.id}
      title={job.title}
      status={savedJob.status}
      action={changeStatusOnPage}
      isOnJobPage
    >
      <ReturnFields
        view={view}
        openedFrom={openedFrom}
        page={page}
        tab={current}
      />
    </StatusSelect>
  );
}

function movedJobOf(
  savedJob: SavedJobRow,
  history: readonly StatusEventRow[],
): MovedJob {
  return {
    status: savedJob.status,
    closed_from: savedJob.closed_from,
    status_event_at: history.at(0)?.at ?? savedJob.updated_at,
    applied_at:
      history.find((event) => event.to_status === "applied")?.at ?? null,
  };
}

// A job that is not saved has no dates on that card.
function headerDatesOf(
  savedJob: SavedJobRow | undefined,
  history: readonly StatusEventRow[],
) {
  return savedJob === undefined
    ? undefined
    : cardDatesOf(
        movedJobOf(savedJob, history),
        undefined,
        new Date(),
        serverTimeZone(),
      );
}

// A job that was read shows its score as the card on Search does, saved or not: the
// badge, "Waiting", or the Score button. One whose listing was never read shows
// what the alert gave: no badge and no tags. The Details card has the facts.
export function JobHeader({ job, history, tags, ...place }: JobHeaderProps) {
  const { savedJob } = job;
  const isRead = job.read_status === "read";
  const dates = headerDatesOf(savedJob, history);
  return (
    <JobFactsCard
      title={job.title}
      company={job.company}
      isAgency={job.is_agency === 1}
      url={job.url}
      linkBoard={job.link_board}
      badge={
        isRead ? (
          <ScoreArea score={cardScoreOf(job)} postingId={job.id} />
        ) : undefined
      }
      note={isRead ? scoreNoteOf(cardScoreOf(job)) : undefined}
      tags={tags}
      timeText={dates?.timeText}
      moveLines={dates?.moveLines}
      end={
        savedJob === undefined ? (
          <PageDecision postingId={job.id}>
            <ReturnFields {...place} tab={place.current} />
          </PageDecision>
        ) : (
          <StatusControl job={job} savedJob={savedJob} {...place} />
        )
      }
    />
  );
}

type JobBodyProps = Pick<
  JobPageProps,
  "job" | "history" | "applications" | "asks"
> & {
  readonly current: JobTab;
  readonly replaceRow: ReplaceRow | undefined;
  // The tab's card, or why an unread job could not be read.
  readonly main: ReactNode;
};

type MainCardProps = Pick<
  JobPageProps,
  "job" | "instructions" | "resume" | "openedFrom" | "page"
> & { readonly current: JobTab };

function ResumeCard({
  job,
  resume,
  openedFrom,
  page,
}: Omit<MainCardProps, "current" | "instructions" | "resume"> & {
  readonly resume: ResumeOfPage;
}) {
  return (
    <ResumeTab
      {...resume}
      facts={{
        title: job.title,
        company: job.company,
        location: job.location,
        payText: payTextOf(job),
        description: job.description ?? "",
      }}
      openHref={openResumeAddress(job.id, page, openedFrom)}
      tabHref={jobAddress(job.id, page, "resume", openedFrom)}
    />
  );
}

function MainCard({ current, instructions, resume, ...place }: MainCardProps) {
  const { job } = place;
  if (current === "description") {
    return <DescriptionCard description={job.description} />;
  }
  if (current === "resume" && resume !== undefined) {
    return <ResumeCard {...place} resume={resume} />;
  }
  return (
    <SummaryCard
      job={job}
      isRead={job.read_status === "read"}
      instructions={instructions}
    />
  );
}

// Details, What they ask for, Score, the applications at the company and History
// are at the right of a laptop beside Overview and Description. A phone shows
// them under Overview only, Details first. The Resume tab has its own two.
function JobBody({
  job,
  history,
  applications,
  asks,
  current,
  replaceRow,
  main,
}: JobBodyProps) {
  if (current === "resume") {
    return <div className={styles.wideBody}>{main}</div>;
  }
  const isRead = job.read_status === "read";
  const sideClassName = (className: string) =>
    current === "overview"
      ? className
      : `${className} ${styles.sideLaptopOnly}`;
  return (
    <div className={styles.body}>
      <div className={sideClassName(styles.detailsAndAsks)}>
        <JobFactsDetails
          job={job}
          now={new Date()}
          timeZone={serverTimeZone()}
          replaceRow={replaceRow}
        />
        {asks === undefined ? null : (
          <AsksCard state={asks} postingId={job.id} />
        )}
      </div>
      <div className={styles.main}>{main}</div>
      <div className={sideClassName(styles.side)}>
        {isRead ? <ScoreCard job={job} /> : null}
        <CompanyApplicationsCard applications={applications} />
        {job.savedJob === undefined ? null : <HistoryCard history={history} />}
      </div>
    </div>
  );
}

type JobCardsProps = Omit<JobBodyProps, "replaceRow" | "main"> &
  Pick<
    JobPageProps,
    | "instructions"
    | "foundOn"
    | "ownerListing"
    | "companyJobs"
    | "openedFrom"
    | "page"
    | "resume"
  >;

function JobCards({
  instructions,
  foundOn,
  ownerListing,
  companyJobs,
  openedFrom,
  page,
  resume,
  ...body
}: JobCardsProps) {
  const { job, current } = body;
  const unread = unreadPostingOf(job, new Date());
  const replaceHref = replaceAddress(job.id, page, openedFrom);
  return (
    <JobBody
      {...body}
      replaceRow={replaceRowOf(foundOn, unread !== undefined, replaceHref)}
      main={
        unread === undefined ? (
          <MainCard
            job={job}
            current={current}
            instructions={instructions}
            resume={resume}
            openedFrom={openedFrom}
            page={page}
          />
        ) : (
          <UnreadCards
            job={job}
            unread={unread}
            listing={ownerListing}
            companyJobs={companyJobs}
          />
        )
      }
    />
  );
}

// A job with no tabs shows its cards alone.
function TabbedCards({
  tabs,
  isNavHiddenOnPhone,
  ...cards
}: JobCardsProps &
  Pick<ComponentProps<typeof JobTabs>, "tabs" | "isNavHiddenOnPhone">) {
  const body = <JobCards {...cards} />;
  return tabs.length === 0 ? (
    body
  ) : (
    <JobTabs
      postingId={cards.job.id}
      tabs={tabs}
      current={cards.current}
      openedFrom={cards.openedFrom}
      page={cards.page}
      isNavHiddenOnPhone={isNavHiddenOnPhone}
    >
      {body}
    </JobTabs>
  );
}

// The back link and the job's card, which a phone leaves out when the resume
// stands alone.
function AboveTheTabs({
  isHiddenOnPhone,
  ...header
}: JobHeaderProps & { readonly isHiddenOnPhone: boolean }) {
  const { view, page } = header;
  return (
    <div
      className={isHiddenOnPhone ? styles.hiddenAboveTabs : styles.unwrapped}
    >
      <BackLink view={view} page={page} />
      <JobHeader {...header} />
    </div>
  );
}

// The route has already checked the session and that the job has a page.
export function JobPage({
  tab,
  applications,
  companyJobs,
  asks,
  instructions,
  foundOn,
  ownerListing,
  resume,
  ...header
}: JobPageProps) {
  const tabs = jobTabsOf(header.job);
  const current = readJobTab(tab, tabs);
  const isResumeAlone = current === "resume" && resume?.isOpen === true;
  return (
    <PageArea>
      <AboveTheTabs
        {...header}
        current={current}
        isHiddenOnPhone={isResumeAlone}
      />
      <RebuildMemoryProvider newest={resume?.newest}>
        <TabbedCards
          {...header}
          applications={applications}
          companyJobs={companyJobs}
          asks={asks}
          instructions={instructions}
          foundOn={foundOn}
          ownerListing={ownerListing}
          resume={resume}
          current={current}
          tabs={tabs}
          isNavHiddenOnPhone={isResumeAlone}
        />
      </RebuildMemoryProvider>
    </PageArea>
  );
}

export function JobNotFound() {
  return (
    <PageArea>
      <Card className={styles.card}>
        <Text as="h2" variant="section-heading" className={styles.notFound}>
          Job not found
        </Text>
        <Text as="p" variant="muted" className={styles.details}>
          There is no page for this job. It may have been dismissed or filtered
          out, or its listing has not been tried yet.
        </Text>
        <Text as="p" variant="hint" className={styles.details}>
          <Link as={RouteLink} variant="navigation" href="/">
            Back to Jobs
          </Link>
        </Text>
      </Card>
    </PageArea>
  );
}
