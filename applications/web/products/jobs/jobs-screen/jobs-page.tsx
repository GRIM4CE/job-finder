import type { ReactNode } from "react";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findMailAccount } from "@job-finder/database/mail-account-queries";
import { isHidingAgencies as readHidingAgencies } from "@job-finder/database/search-setting-queries";
import {
  type JobsSort,
  listFeedPostings,
  type NewPostingRow,
  type PostingFeed,
} from "@job-finder/database/posting-queries";
import {
  listSavedJobs,
  type JobStageView,
  type JobsView,
  type SavedJobWithPosting,
  type ViewCounts,
} from "@job-finder/database/saved-job-queries";
import {
  listUnverifiedPostings,
  type UnverifiedPostingRow,
} from "@job-finder/database/unverified-posting-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { requireSignedInSession } from "../../../request/signed-in-session";
import styles from "./jobs-page.module.scss";
import {
  PostingCard,
  type PostingCardPosting,
} from "../new-posting-card/posting-card";
import { cardDescriptionOf, cardScoreOf } from "../score-badge/score-state";
import {
  UnverifiedPostingCard,
  type UnverifiedCardPosting,
} from "../new-posting-card/unverified-posting-card";
import { applicationLineFor } from "../company-applications/application-line";
import { cardTagsOf } from "../posting-asks/card-tags";
import { readOwnerFacts } from "../posting-asks/owner-facts";
import { type CardDates, cardDatesOf } from "../posting-details/move-lines";
import { postingTimeText } from "../posting-details/posting-text";
import { unreadLineOf } from "../posting-details/unread-line-text";
import { SavedJobCard } from "../saved-job-card/saved-job-card";
import {
  countPages,
  JOBS_PAGE_SIZE,
  pageOffset,
  settlePage,
} from "../views/page-number";
import { isNewList, type NewList } from "../views/jobs-views";
import { SearchRow } from "../search-filters/search-row";
import { AgenciesHiddenLine, EmptyJobs, NoNewJobs } from "./empty-search";
import { SortSelect } from "./list-selects";
import { PageControls } from "./page-controls";
import { SavedJobWeeks } from "./saved-job-weeks";

// One element inside PageArea, so its gap adds no space in the list. A list and
// its centered message share it, so the row over them stays where it is.
function PostingsColumn({
  isCentered = false,
  children,
}: {
  isCentered?: boolean;
  children: ReactNode;
}) {
  return (
    <PageArea>
      <div className={isCentered ? styles.emptyColumn : undefined}>
        {children}
      </div>
    </PageArea>
  );
}

function NothingHere({ isHidingAgencies }: { isHidingAgencies: boolean }) {
  return (
    <div className={styles.nothingHere}>
      <Text as="p" variant="muted">
        Nothing here yet.
      </Text>
      {isHidingAgencies ? <AgenciesHiddenLine /> : undefined}
    </div>
  );
}

// A row from the database has a null prototype, which a server component cannot
// pass to a client one.
function cardPostingOf(posting: NewPostingRow): PostingCardPosting {
  return {
    id: posting.id,
    title: posting.title,
    company: posting.company,
    location: posting.location,
    url: posting.url,
    industry: posting.industry,
    is_agency: posting.is_agency,
  };
}

function unverifiedCardPostingOf(
  posting: UnverifiedPostingRow,
): UnverifiedCardPosting {
  return {
    id: posting.id,
    title: posting.title,
    company: posting.company,
    location: posting.location,
    url: posting.url,
    is_agency: posting.is_agency,
  };
}

type PostingListProps = {
  readonly feed: PostingFeed;
  readonly postings: readonly NewPostingRow[];
  readonly page: number;
  readonly pageCount: number;
  readonly sort: JobsSort;
};

function PostingList({
  feed,
  postings,
  page,
  pageCount,
  sort,
}: PostingListProps) {
  const now = new Date();
  const timeZone = serverTimeZone();
  const facts = readOwnerFacts(getSharedDatabase(process.env), now);
  return (
    <>
      <ul className={styles.list}>
        {postings.map((posting) => (
          <PostingCard
            key={posting.id}
            posting={cardPostingOf(posting)}
            score={cardScoreOf(posting)}
            description={cardDescriptionOf(posting)}
            tags={cardTagsOf(posting.posting_read, facts)}
            timeText={postingTimeText(posting, now, timeZone)}
            applicationLine={applicationLineFor(posting.id, now, timeZone)}
            view={feed}
            page={page}
            sort={sort}
          />
        ))}
      </ul>
      <PageControls view={feed} page={page} pageCount={pageCount} sort={sort} />
    </>
  );
}

type UnverifiedListProps = {
  readonly postings: readonly UnverifiedPostingRow[];
  readonly page: number;
  readonly pageCount: number;
  readonly sort: JobsSort;
};

function UnverifiedList({
  postings,
  page,
  pageCount,
  sort,
}: UnverifiedListProps) {
  const now = new Date();
  const timeZone = serverTimeZone();
  return (
    <>
      <ul className={styles.list}>
        {postings.map((posting) => (
          <UnverifiedPostingCard
            key={posting.id}
            posting={unverifiedCardPostingOf(posting)}
            line={unreadLineOf(posting, now).text}
            timeText={postingTimeText(
              { first_seen_at: posting.first_seen_at, posted_at: null },
              now,
              timeZone,
            )}
            applicationLine={applicationLineFor(posting.id, now, timeZone)}
            page={page}
            sort={sort}
          />
        ))}
      </ul>
      <PageControls
        view="unverified"
        page={page}
        pageCount={pageCount}
        sort={sort}
      />
    </>
  );
}

function savedCardDatesOf(
  savedJob: SavedJobWithPosting,
  now: Date,
  timeZone: string,
): CardDates {
  const postedText = postingTimeText(savedJob, now, timeZone);
  return cardDatesOf(savedJob, postedText, now, timeZone);
}

function SavedJobList({
  savedJobs,
  view,
  page,
  pageCount,
  sort,
}: {
  savedJobs: readonly SavedJobWithPosting[];
  view: JobStageView;
  page: number;
  pageCount: number;
  sort: JobsSort;
}) {
  const now = new Date();
  const timeZone = serverTimeZone();
  const facts = readOwnerFacts(getSharedDatabase(process.env), now);
  return (
    <PostingsColumn>
      <div className={styles.listRow}>
        <SortSelect view={view} sort={sort} />
      </div>
      <SavedJobWeeks
        savedJobs={savedJobs}
        sort={sort}
        renderCard={(savedJob) => (
          <SavedJobCard
            key={savedJob.id}
            savedJob={savedJob}
            view={view}
            dates={savedCardDatesOf(savedJob, now, timeZone)}
            tags={cardTagsOf(savedJob.posting_read, facts)}
            page={page}
            sort={sort}
          />
        )}
      />
      <PageControls view={view} page={page} pageCount={pageCount} sort={sort} />
    </PostingsColumn>
  );
}

function FeedView({
  feed,
  total,
  requestedPage,
  sort,
}: ViewProps & { feed: PostingFeed }) {
  const pageCount = countPages(total);
  const page = settlePage(requestedPage, pageCount);
  const { postings } = listFeedPostings(
    getSharedDatabase(process.env),
    feed,
    new Date(),
    { limit: JOBS_PAGE_SIZE, offset: pageOffset(page), sort },
  );
  return (
    <PostingList
      feed={feed}
      postings={postings}
      page={page}
      pageCount={pageCount}
      sort={sort}
    />
  );
}

function UnverifiedView({ total, requestedPage, sort }: ViewProps) {
  const pageCount = countPages(total);
  const page = settlePage(requestedPage, pageCount);
  const postings = listUnverifiedPostings(
    getSharedDatabase(process.env),
    new Date(),
    JOBS_PAGE_SIZE,
    pageOffset(page),
  );
  return (
    <UnverifiedList
      postings={postings}
      page={page}
      pageCount={pageCount}
      sort={sort}
    />
  );
}

function StageView({
  view,
  total,
  requestedPage,
  sort,
}: ViewProps & { view: JobStageView }) {
  const pageCount = countPages(total);
  const page = settlePage(requestedPage, pageCount);
  const savedJobs = listSavedJobs(getSharedDatabase(process.env), view, {
    limit: JOBS_PAGE_SIZE,
    offset: pageOffset(page),
    sort,
  });
  return savedJobs.length === 0 ? (
    <PostingsColumn>
      <NothingHere isHidingAgencies={false} />
    </PostingsColumn>
  ) : (
    <SavedJobList
      savedJobs={savedJobs}
      view={view}
      page={page}
      pageCount={pageCount}
      sort={sort}
    />
  );
}

type ViewProps = {
  readonly total: number;
  readonly requestedPage: number;
  readonly sort: JobsSort;
};

type JobsPageProps = {
  readonly band?: ReactNode;
  // Under "No new jobs". The route passes it, because it is another product's.
  readonly mailSentence?: ReactNode;
  readonly view: JobsView;
  // As the address asks for it; a page past the last one shows the last.
  readonly requestedPage: number;
  readonly sort: JobsSort;
  readonly counts: ViewCounts;
};

function isFirstRun(counts: ViewCounts): boolean {
  return (
    Object.values(counts).every((count) => count === 0) &&
    findMailAccount(getSharedDatabase(process.env)) === undefined
  );
}

type NewViewProps = Pick<
  JobsPageProps,
  "counts" | "mailSentence" | "requestedPage" | "sort"
> & { view: NewList; isHidingAgencies: boolean };

function NewListBody({
  view,
  counts,
  mailSentence,
  isHidingAgencies,
  ...order
}: NewViewProps) {
  const total = counts[view];
  if (total === 0) {
    return view === "new" ? (
      <NoNewJobs
        mailSentence={mailSentence}
        isHidingAgencies={isHidingAgencies}
      />
    ) : (
      <NothingHere isHidingAgencies={isHidingAgencies} />
    );
  }
  return view === "unverified" ? (
    <UnverifiedView total={total} {...order} />
  ) : (
    <FeedView feed={view} total={total} {...order} />
  );
}

function NewView(props: NewViewProps) {
  const { view, counts, isHidingAgencies, sort } = props;
  return (
    <PostingsColumn isCentered={view === "new" && counts.new === 0}>
      <SearchRow
        view={view}
        counts={counts}
        sort={sort}
        isHidingAgencies={isHidingAgencies}
      />
      <NewListBody {...props} />
    </PostingsColumn>
  );
}

function ViewBody({
  view,
  counts,
  mailSentence,
  isHidingAgencies,
  ...order
}: Omit<JobsPageProps, "band"> & { isHidingAgencies: boolean }) {
  return isNewList(view) ? (
    <NewView
      view={view}
      counts={counts}
      mailSentence={mailSentence}
      isHidingAgencies={isHidingAgencies}
      {...order}
    />
  ) : (
    <StageView view={view} total={counts[view]} {...order} />
  );
}

// With the switch on, a Search that shows nothing is not a first run: the
// icon that turns it off must stay in reach.
export async function JobsPage({ band, ...list }: JobsPageProps) {
  await requireSignedInSession();
  const isHidingAgencies = readHidingAgencies(getSharedDatabase(process.env));
  if (!isHidingAgencies && list.view === "new" && isFirstRun(list.counts)) {
    return (
      <>
        {band}
        <EmptyJobs />
      </>
    );
  }
  return (
    <>
      {band}
      <ViewBody {...list} isHidingAgencies={isHidingAgencies} />
    </>
  );
}
