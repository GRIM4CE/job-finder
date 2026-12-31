// Server and client files both import this, so it has no "use client" or "use
// server".
import type { JobDetails } from "@job-finder/database/job-details-queries";
import { LOWEST_NEW_SCORE } from "@job-finder/database/posting-limits";
import {
  END_STATUSES,
  IN_PROGRESS_STATUSES,
} from "@job-finder/database/saved-job-statuses";
import { isUnread } from "@job-finder/database/unread-listing";
import type {
  JobStageView,
  JobsView,
  SavedJobStatus,
} from "@job-finder/database/saved-job-queries";

export const JOBS_VIEWS: readonly JobsView[] = [
  "new",
  "unverified",
  ...IN_PROGRESS_STATUSES,
  "closed",
  "low",
];

// What the sidebar and the phone's menu list. Unverified and Low scores are
// lists of Search, not sections.
export type JobsSection = "new" | JobStageView;

export const JOBS_SECTIONS: readonly JobsSection[] = [
  "new",
  ...IN_PROGRESS_STATUSES,
  "closed",
];

// Search always shows. The others show while they hold a job or are open, so
// the open section never vanishes under the owner.
export function shownSections(
  counts: Readonly<Record<JobsSection, number>>,
  openSection?: JobsSection,
): readonly JobsSection[] {
  return JOBS_SECTIONS.filter(
    (section) =>
      section === "new" || counts[section] > 0 || section === openSection,
  );
}

const DEFAULT_JOBS_VIEW: JobsView = "new";

// Undefined for a missing, repeated or unknown value.
export function findJobsView(
  value: string | string[] | undefined,
): JobsView | undefined {
  return JOBS_VIEWS.find((view) => view === value);
}

export function readJobsView(value: string | string[] | undefined): JobsView {
  return findJobsView(value) ?? DEFAULT_JOBS_VIEW;
}

// For a job's page: the list its address names, and the one its link back names,
// which is that one or else the one the job is in now.
export function readJobLists(
  value: string | string[] | undefined,
  current: JobsView,
): { readonly openedFrom: JobsView | undefined; readonly view: JobsView } {
  const openedFrom = findJobsView(value);
  return { openedFrom, view: openedFrom ?? current };
}

export function statusName(word: string): string {
  const spaced = word.replace("_", " ");
  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
}

// The view is "new" in the address and the code, and Search on the screen.
const GIVEN_VIEW_NAMES: Partial<Record<JobsView, string>> = {
  new: "Search",
  low: "Low scores",
};

export function viewName(view: JobsView): string {
  return GIVEN_VIEW_NAMES[view] ?? statusName(view);
}

export type NewList = "new" | "unverified" | "low";

export const NEW_LISTS: readonly NewList[] = ["new", "unverified", "low"];

export function isNewList(value: string): value is NewList {
  return NEW_LISTS.some((list) => list === value);
}

export function sectionOfView(view: JobsView): JobsSection {
  return view === "unverified" || view === "low" ? "new" : view;
}

// A dismissed job is in no view.
export function viewOfStatus(status: SavedJobStatus): JobsView | undefined {
  if (END_STATUSES.some((endStatus) => endStatus === status)) {
    return "closed";
  }
  return IN_PROGRESS_STATUSES.find((inProgress) => inProgress === status);
}

// The view a job's page links back to. A job that is not saved is in Unverified
// while unread, in Low scores with a worth-applying score under the limit, and
// otherwise in Search. A dismissed job has no view.
export function viewOfJob(
  job: Pick<
    JobDetails,
    "savedJob" | "worth_applying" | "read_status" | "last_error"
  >,
): JobsView | undefined {
  if (job.savedJob !== undefined) {
    return viewOfStatus(job.savedJob.status);
  }
  if (isUnread(job)) {
    return "unverified";
  }
  return job.worth_applying !== null && job.worth_applying < LOWEST_NEW_SCORE
    ? "low"
    : "new";
}
