import { readChangeMark } from "@job-finder/database/change-mark-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findPostingRead } from "@job-finder/database/deep-read-queries";
import { findReplaceableJob } from "@job-finder/database/job-details-queries";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { notFound } from "next/navigation";
import {
  comparedWithBank,
  headerTagsOf,
} from "../../../../../products/jobs/posting-asks/compared-with-bank";
import { ReplacePage } from "../../../../../products/jobs/replace-posting/replace-page";
import { readJobsSort } from "../../../../../products/jobs/views/jobs-sort";
import {
  readJobLists,
  viewOfJob,
} from "../../../../../products/jobs/views/jobs-views";
import { readPageNumber } from "../../../../../products/jobs/views/page-number";
import { readRecordId } from "../../../../../request/read-record-id";
import { requireSignedInSession } from "../../../../../request/signed-in-session";
import { JobFrame } from "../job-frame";

type ReplaceRouteProps = {
  params: Promise<{ postingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ReplaceRoute({
  params,
  searchParams,
}: ReplaceRouteProps) {
  const { postingId } = await params;
  const { view: viewParameter, page, sort } = await searchParams;
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  // Read before anything the page shows, so a change made while it is drawn is
  // not missed.
  const seenMark = readChangeMark(database);
  const id = readRecordId(postingId);
  const job = id === undefined ? undefined : findReplaceableJob(database, id);
  const view = job === undefined ? undefined : viewOfJob(job);
  if (job === undefined || view === undefined) {
    notFound();
  }
  return (
    <JobFrame database={database} view={view}>
      <ReplacePage
        job={job}
        {...readJobLists(viewParameter, view)}
        page={readPageNumber(page)}
        sort={readJobsSort(sort)}
        tags={headerTagsOf(
          comparedWithBank(database, findPostingRead(database, job.id)),
        )}
        ownerListing={findOwnerListing(database, job.id)}
        seenMark={seenMark}
      />
    </JobFrame>
  );
}
