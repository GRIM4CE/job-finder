import type { ReactNode } from "react";
import { listBoardFits } from "@job-finder/database/board-fit-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { listScoredCompanyJobs } from "@job-finder/database/company-job-queries";
import { findMailAccount } from "@job-finder/database/mail-account-queries";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import {
  readSearchSwitches,
  type SearchSwitches,
} from "@job-finder/database/search-setting-queries";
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
import { unverifiedGrayLine } from "../board-fits/board-fits-words";
import { applicationLineFor } from "../company-applications/application-line";
import { otherScoresText } from "../company-jobs/company-jobs-words";
import { cardTagsOf } from "../posting-asks/card-tags";
import { readOwnerFacts } from "../posting-asks/owner-facts";
import { type CardDates, cardDatesOf } from "../posting-details/move-lines";
import { postingTimeText } from "../posting-details/posting-text";
import { givenListingOf } from "../replace-posting/replace-forms";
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
import {
  EmptyJobs,
  HiddenLines,
  isFirstRunSearch,
  NoNewJobs,
} from "./empty-search";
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

// A list of saved jobs hides nothing.
const NOTHING_HIDDEN: SearchSwitches = {
  isHidingAgencies: false,
  isHidingContracts: false,
};

function NothingHere({ switches }: { switches: SearchSwitches }) {
  return (
    <div className={styles.nothingHere}>
      <Text as="p" variant="muted">
        Nothing here yet.
      </Text>
      <HiddenLines {...switches} />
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
    link_board: posting.link_board,
    industry: posting.industry,
    company_label: posting.company_label,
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
};

function PostingList({ feed, postings, page, pageCount }: PostingListProps) {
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
          />
        ))}
      </ul>
      <PageControls view={feed} page={page} pageCount={pageCount} />
    </>
  );
}

type UnverifiedListProps = {
  readonly postings: readonly UnverifiedPostingRow[];
  readonly page: number;
  readonly pageCount: number;
};

function UnverifiedList({ postings, page, pageCount }: UnverifiedListProps) {
  const now = new Date();
  const timeZone = serverTimeZone();
  const database = getSharedDatabase(process.env);
  return (
    <>
      <ul className={styles.list}>
        {postings.map((posting) => (
          <UnverifiedPostingCard
            key={posting.id}
            posting={unverifiedCardPostingOf(posting)}
            line={unreadLineOf(posting, now).text}
            otherScoresLine={unverifiedGrayLine(
              listBoardFits(database, posting.id).length,
              otherScoresText(listScoredCompanyJobs(database, posting.id)),
            )}
            timeText={postingTimeText(
              { first_seen_at: posting.first_seen_at, posted_at: null },
              now,
              timeZone,
            )}
            applicationLine={applicationLineFor(posting.id, now, timeZone)}
            listing={givenListingOf(findOwnerListing(database, posting.id))}
            page={page}
          />
        ))}
      </ul>
      <PageControls view="unverified" page={page} pageCount={pageCount} />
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
          />
        )}
      />
      <PageControls view={view} page={page} pageCount={pageCount} />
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
    />
  );
}

function UnverifiedView({ total, requestedPage }: ViewProps) {
  const pageCount = countPages(total);
  const page = settlePage(requestedPage, pageCount);
  const postings = listUnverifiedPostings(
    getSharedDatabase(process.env),
    new Date(),
    JOBS_PAGE_SIZE,
    pageOffset(page),
  );
  return (
    <UnverifiedList postings={postings} page={page} pageCount={pageCount} />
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
      <NothingHere switches={NOTHING_HIDDEN} />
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

type NewViewProps = Pick<
  JobsPageProps,
  "counts" | "mailSentence" | "requestedPage" | "sort"
> & { view: NewList; switches: SearchSwitches };

function NewListBody({
  view,
  counts,
  mailSentence,
  switches,
  ...order
}: NewViewProps) {
  const total = counts[view];
  if (total === 0) {
    return view === "new" ? (
      <NoNewJobs mailSentence={mailSentence} switches={switches} />
    ) : (
      <NothingHere switches={switches} />
    );
  }
  return view === "unverified" ? (
    <UnverifiedView total={total} {...order} />
  ) : (
    <FeedView feed={view} total={total} {...order} />
  );
}

function NewView(props: NewViewProps) {
  const { view, counts, switches, sort } = props;
  return (
    <PostingsColumn isCentered={view === "new" && counts.new === 0}>
      <SearchRow view={view} counts={counts} sort={sort} switches={switches} />
      <NewListBody {...props} />
    </PostingsColumn>
  );
}

function ViewBody({
  view,
  counts,
  mailSentence,
  switches,
  ...order
}: Omit<JobsPageProps, "band"> & { switches: SearchSwitches }) {
  return isNewList(view) ? (
    <NewView
      view={view}
      counts={counts}
      mailSentence={mailSentence}
      switches={switches}
      {...order}
    />
  ) : (
    <StageView view={view} total={counts[view]} {...order} />
  );
}

export async function JobsPage({ band, ...list }: JobsPageProps) {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const switches = readSearchSwitches(database);
  const hasMailAccount = () => findMailAccount(database) !== undefined;
  if (isFirstRunSearch(list.view, list.counts, switches, hasMailAccount)) {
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
      <ViewBody {...list} switches={switches} />
    </>
  );
}
