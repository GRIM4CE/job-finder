import {
  type BankVersionRow,
  findBankVersion,
  getNewestBankVersion,
} from "@job-finder/database/bank-version-queries";
import { listBoardFits } from "@job-finder/database/board-fit-queries";
import { readChangeMark } from "@job-finder/database/change-mark-queries";
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import {
  listCompanyApplications,
  listEndedApplications,
} from "@job-finder/database/company-application-queries";
import { listScoredCompanyJobs } from "@job-finder/database/company-job-queries";
import {
  findPostingRead,
  hasOpenDeepReadTask,
} from "@job-finder/database/deep-read-queries";
import {
  findJobDetails,
  type JobDetails,
} from "@job-finder/database/job-details-queries";
import { findOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { listOwnerNotes } from "@job-finder/database/owner-note-queries";
import {
  findResumeLayout,
  type ResumeLayout,
} from "@job-finder/database/resume-layout-queries";
import {
  type BuiltResume,
  findShownResume,
  isSavedBeforeResumes,
  type ShownResume,
} from "@job-finder/database/resume-queries";
import { listReviewFindings } from "@job-finder/database/review-finding-queries";
import {
  listStatusEvents,
  type SavedJobRow,
  type StatusEventRow,
} from "@job-finder/database/saved-job-queries";
import { findFirstSightingSource } from "@job-finder/database/sighting-queries";
import { findTopGaps } from "@job-finder/database/top-gap-queries";
import { isUnread } from "@job-finder/database/unread-listing";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { readStoredBank } from "@job-finder/portfolio-client/stored-bank";
import {
  readTechnologyRules,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { buildFingerprintOf } from "@job-finder/resume-building/build-fingerprint";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { notFound } from "next/navigation";
import { companyJobRowsOf } from "../../../../products/jobs/company-jobs/company-jobs-words";
import { JobPage } from "../../../../products/jobs/job-page/job-page";
import { LiveUpdates } from "../../../../products/jobs/live-updates/live-updates";
import { asksStateOf } from "../../../../products/jobs/posting-asks/asks-state";
import {
  comparedWithBank,
  headerTagsOf,
} from "../../../../products/jobs/posting-asks/compared-with-bank";
import { foundOnOf } from "../../../../products/jobs/posting-details/alert-site";
import {
  readJobLists,
  viewOfJob,
} from "../../../../products/jobs/views/jobs-views";
import {
  readPageNumber,
  resumePdfAddress,
} from "../../../../products/jobs/views/page-number";
import { givenListingOf } from "../../../../products/jobs/replace-posting/replace-forms";
import { isRebuildOffered } from "../../../../products/jobs/resume-tab/out-of-date";
import { newestBuildOf } from "../../../../products/jobs/resume-tab/rebuild-link-state";
import {
  resumeGapsOf,
  tagsByBulletOf,
} from "../../../../products/jobs/resume-tab/resume-gaps";
import {
  notesStateOf,
  resumeNotesOf,
} from "../../../../products/jobs/resume-tab/resume-notes";
import {
  resumeTabStateOf,
  sheetPhoneOf,
} from "../../../../products/jobs/resume-tab/resume-tab-state";
import type { ResumeReview } from "../../../../products/jobs/resume-tab/review-card";
import { readRecordId } from "../../../../request/read-record-id";
import { requireSignedInSession } from "../../../../request/signed-in-session";
import { JobFrame } from "./job-frame";

// A job that is not saved has no history.
function historyOf(database: Database, job: JobDetails): StatusEventRow[] {
  return job.savedJob === undefined
    ? []
    : listStatusEvents(database, job.savedJob.id);
}

// What the page shows of the posting's read. A job whose listing was never read
// has no read and no task, so no card and no instructions.
function postingReadPropsOf(database: Database, job: JobDetails) {
  const read = findPostingRead(database, job.id);
  const compared = comparedWithBank(database, read);
  const conditions = compared?.conditions;
  return {
    instructions: read?.latest.instructions,
    tags: headerTagsOf(compared),
    asks: asksStateOf({
      read,
      isWaiting: hasOpenDeepReadTask(database, job.id),
      description: job.description ?? "",
      conditions,
    }),
    rules: compared?.rules,
  };
}

// What the address asks of the Resume tab, and the owner's pairs and swaps where
// the posting's read has had them read.
type ResumeAsked = {
  readonly open: string | string[] | undefined;
  readonly notes: string | string[] | undefined;
  readonly size: string | string[] | undefined;
  readonly rules: TechnologyRules | undefined;
};

// What is true now, read once for the page.
type ReadNow = {
  readonly bank: BankVersionRow | undefined;
  readonly rules: TechnologyRules;
  readonly phone: string | undefined;
};

// A built resume with the copy of the bank it was built from.
type BuiltFrom = {
  readonly built: BuiltResume;
  readonly bank: ResumeBank;
};

function builtFromOf(
  database: Database,
  built: BuiltResume | undefined,
): BuiltFrom | undefined {
  const version =
    built === undefined
      ? undefined
      : findBankVersion(database, built.bank_version_id);
  return built === undefined || version === undefined
    ? undefined
    : { built, bank: readStoredBank(version) };
}

// The notes of the built resume.
function notesOf(
  database: Database,
  from: BuiltFrom | undefined,
  { description }: JobDetails,
  notes: ResumeAsked["notes"],
  rules: TechnologyRules,
  layout: ResumeLayout | undefined,
) {
  const state = notesStateOf(notes, from?.built);
  if (state !== "on" || from === undefined) {
    return state === "off" ? state : undefined;
  }
  return resumeNotesOf({
    ...from,
    description: description ?? "",
    rules,
    topThird: layout?.topThird,
    topGaps: findTopGaps(database, from.built.id),
  });
}

// What the Gaps card says of the built resume.
function gapsOf({ built, bank }: BuiltFrom) {
  const tags = tagsByBulletOf(bank);
  return resumeGapsOf(built, new Date(), serverTimeZone(), tags);
}

// The review of the built resume shown, and the owner's notes on it.
function reviewOf(
  database: Database,
  built: BuiltResume | undefined,
): ResumeReview | undefined {
  return built === undefined
    ? undefined
    : {
        resumeId: built.id,
        state: built.review_state,
        findings: listReviewFindings(database, built.id),
        ownerNotes: listOwnerNotes(database, built.id),
      };
}

// The number on a built resume's sheet, the lines its PDF broke it into, where
// the PDF is, and whether it can be rebuilt.
function sheetOfBuilt(
  database: Database,
  { posting_id: postingId, status }: SavedJobRow,
  shown: ShownResume | undefined,
  { bank, rules, phone }: ReadNow,
) {
  const built = shown?.built;
  if (built === undefined) {
    const none = { phone: undefined, layout: undefined, pdfHref: undefined };
    return { ...none, isOutOfDate: false };
  }
  return {
    phone: sheetPhoneOf(built, phone, shown?.sent),
    layout: findResumeLayout(database, built.id),
    pdfHref:
      built.page_count === null ? undefined : resumePdfAddress(postingId),
    isOutOfDate: isRebuildOffered(status, built, {
      bankVersionId: bank?.id,
      fingerprint: buildFingerprintOf(rules),
      phone,
    }),
  };
}

// Only the PDF's page has a size it prints at.
function isFullSizeOf(
  size: ResumeAsked["size"],
  layout: ResumeLayout | undefined,
): boolean {
  return size === "full" && layout !== undefined;
}

// What the Resume tab of a saved job shows.
function resumeOf(database: Database, job: JobDetails, asked: ResumeAsked) {
  const { savedJob } = job;
  if (savedJob === undefined) {
    return undefined;
  }
  const shown = findShownResume(database, savedJob.id);
  const now = {
    bank: getNewestBankVersion(database),
    // A job whose read is not done has not had them read.
    rules: asked.rules ?? readTechnologyRules(database),
    phone: findOwnerPhone(database),
  };
  const facts = {
    built: shown?.built?.content,
    newest: shown?.newest,
    hasBank: now.bank !== undefined,
    isSavedBefore: isSavedBeforeResumes(database, savedJob),
  };
  const state = resumeTabStateOf(facts, serverTimeZone());
  const from = builtFromOf(database, shown?.built);
  const sheet = sheetOfBuilt(database, savedJob, shown, now);
  return {
    savedJobId: savedJob.id,
    state,
    gaps: from === undefined ? undefined : gapsOf(from),
    review: reviewOf(database, shown?.built),
    ...sheet,
    newest: newestBuildOf(facts.newest),
    // Only a built resume stands alone.
    isOpen: asked.open === "resume" && state.kind === "built",
    notes: notesOf(database, from, job, asked.notes, now.rules, sheet.layout),
    // As the address has it, whether or not the resume has notes to show.
    hasNotesAsked: asked.notes === "on",
    isFullSize: isFullSizeOf(asked.size, sheet.layout),
  };
}

type JobRouteProps = {
  params: Promise<{ postingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function applicationsAt(database: Database, postingId: number) {
  return [
    ...listCompanyApplications(database, postingId),
    ...listEndedApplications(database, postingId),
  ];
}

// What is known at an unread job's company: the jobs on its board that fit, and
// the other scored jobs, each with whether it has a page to link to.
function companyJobsAt(database: Database, job: JobDetails) {
  if (!isUnread(job)) {
    return { fitsOnBoard: [], scored: [] };
  }
  const jobs = listScoredCompanyJobs(database, job.id);
  const rows = companyJobRowsOf(jobs, new Date(), serverTimeZone());
  return {
    fitsOnBoard: listBoardFits(database, job.id),
    scored: rows.map((row) => ({
      ...row,
      hasPage: findJobDetails(database, row.id) !== undefined,
    })),
  };
}

// The link given for an unread job that is not saved, and whether the page
// listens for changes.
function linkAndUpdatesOf(database: Database, job: JobDetails) {
  const isAwaitingRead = job.savedJob === undefined && isUnread(job);
  const ownerListing = isAwaitingRead
    ? givenListingOf(findOwnerListing(database, job.id))
    : undefined;
  // Between a read and the filter's verdict an unread job has no page, so it
  // listens only while the owner's link is read, to show how that ended.
  const isLive = !isAwaitingRead || ownerListing?.read_status === "waiting";
  return { ownerListing, isLive };
}

export default async function JobRoute({
  params,
  searchParams,
}: JobRouteProps) {
  const { postingId } = await params;
  const asked = await searchParams;
  const { page, tab, open, notes, size } = asked;
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  // Read before anything the page shows, so a change made while it is drawn is
  // not missed.
  const seenMark = readChangeMark(database);
  const id = readRecordId(postingId);
  const job = id === undefined ? undefined : findJobDetails(database, id);
  const view = job === undefined ? undefined : viewOfJob(job);
  if (job === undefined || view === undefined) {
    notFound();
  }
  const { rules, ...readProps } = postingReadPropsOf(database, job);
  const { ownerListing, isLive } = linkAndUpdatesOf(database, job);
  return (
    <JobFrame database={database} view={view}>
      <JobPage
        job={job}
        {...readJobLists(asked.view, view)}
        page={readPageNumber(page)}
        tab={tab}
        history={historyOf(database, job)}
        resume={resumeOf(database, job, { open, notes, size, rules })}
        applications={applicationsAt(database, job.id)}
        companyJobs={companyJobsAt(database, job)}
        foundOn={foundOnOf(job, findFirstSightingSource(database, job.id))}
        ownerListing={ownerListing}
        {...readProps}
      />
      {isLive ? <LiveUpdates seenMark={seenMark} /> : undefined}
    </JobFrame>
  );
}
