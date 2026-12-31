import { readChangeMark } from "@job-finder/database/change-mark-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { JobsPage } from "../../products/jobs/jobs-screen/jobs-page";
import { LiveUpdates } from "../../products/jobs/live-updates/live-updates";
import {
  readJobsView,
  sectionOfView,
  viewName,
} from "../../products/jobs/views/jobs-views";
import { readJobsSort } from "../../products/jobs/views/jobs-sort";
import { ListPlace } from "../../products/jobs/views/list-place";
import {
  countPages,
  readPageNumber,
  settlePage,
  viewAddress,
} from "../../products/jobs/views/page-number";
import { SectionLinks } from "../../products/jobs/views/section-links";
import { LastCheckSentence } from "../../products/gmail-connection/mail-status/last-check-sentence";
import { MailCheckLine } from "../../products/gmail-connection/mail-status/mail-check-line";
import { ReconnectBand } from "../../products/gmail-connection/mail-status/reconnect-band";
import { SignedInFrame } from "../../layout/signed-in-frame";
import { requireSignedInSession } from "../../request/signed-in-session";

// Each route renders the frame itself: a layout is not rendered again on a
// visit, so the mail line, the band and the counts would go stale there.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const {
    view: viewParameter,
    page: pageParameter,
    sort: sortParameter,
  } = await searchParams;
  await requireSignedInSession();
  const view = readJobsView(viewParameter);
  const database = getSharedDatabase(process.env);
  // Read before anything the page shows, so a change made while it is drawn is
  // not missed.
  const seenMark = readChangeMark(database);
  const counts = countJobsByView(database, new Date());
  const section = sectionOfView(view);
  const requestedPage = readPageNumber(pageParameter);
  const sort = readJobsSort(sortParameter);
  // The page the list shows, which its cards and their links back name.
  const shownPage = settlePage(requestedPage, countPages(counts[view]));
  return (
    <SignedInFrame
      headerLine={<MailCheckLine />}
      sidebarLine={<MailCheckLine />}
      pageName={viewName(section)}
      sectionLinks={<SectionLinks counts={counts} currentSection={section} />}
    >
      <JobsPage
        band={<ReconnectBand />}
        mailSentence={<LastCheckSentence />}
        view={view}
        requestedPage={requestedPage}
        sort={sort}
        counts={counts}
      />
      <ListPlace address={viewAddress(view, shownPage, sort)} />
      <LiveUpdates seenMark={seenMark} />
    </SignedInFrame>
  );
}
