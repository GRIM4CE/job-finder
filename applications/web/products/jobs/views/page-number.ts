// Server and client files both import this, so it has no "use client" or "use
// server".
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { readFormText } from "../../../request/read-form-text";
import type { JobTab } from "../job-page/job-tabs";
import { findJobsView, readJobsView } from "./jobs-views";

export const JOBS_PAGE_SIZE = 20;

const FIRST_PAGE = 1;

const WHOLE_NUMBER = /^\d+$/;

// A missing, repeated or malformed value is the first page. A whole number too
// large to count is clamped, so the page that settles it is the last one and
// no unsafe integer reaches a query.
export function readPageNumber(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !WHOLE_NUMBER.test(value)) {
    return FIRST_PAGE;
  }
  const page = Number(value);
  return page < FIRST_PAGE
    ? FIRST_PAGE
    : Math.min(page, Number.MAX_SAFE_INTEGER);
}

export function countPages(total: number): number {
  return Math.max(FIRST_PAGE, Math.ceil(total / JOBS_PAGE_SIZE));
}

// A page past the last one is the last page.
export function settlePage(page: number, pageCount: number): number {
  return Math.min(page, pageCount);
}

export function pageOffset(page: number): number {
  return (page - FIRST_PAGE) * JOBS_PAGE_SIZE;
}

function pageParameter(page: number): string | undefined {
  return page > FIRST_PAGE ? `page=${String(page)}` : undefined;
}

// A job's addresses name the list it was opened from, and none for a job opened
// from no list.
function jobParameters(
  view: JobsView | undefined,
  page: number,
): readonly (string | undefined)[] {
  return [view === undefined ? undefined : `view=${view}`, pageParameter(page)];
}

function withParameters(
  path: string,
  parameters: readonly (string | undefined)[],
): string {
  const given = parameters.filter((parameter) => parameter !== undefined);
  return given.length === 0 ? path : `${path}?${given.join("&")}`;
}

// The first page is left out of an address.
export function viewAddress(view: JobsView, page = FIRST_PAGE): string {
  return withParameters("/", [`view=${view}`, pageParameter(page)]);
}

// The view and the page are those of the list the job was opened from.
export function jobAddress(
  postingId: number,
  page = FIRST_PAGE,
  tab: JobTab = "overview",
  view?: JobsView,
): string {
  return withParameters(`/jobs/${String(postingId)}`, [
    ...jobParameters(view, page),
    tab === "overview" ? undefined : `tab=${tab}`,
  ]);
}

// The Resume tab's address that shows the resume alone on a phone.
export function openResumeAddress(
  postingId: number,
  page = FIRST_PAGE,
  view?: JobsView,
): string {
  return withParameters(`/jobs/${String(postingId)}`, [
    ...jobParameters(view, page),
    "tab=resume",
    "open=resume",
  ]);
}

// The file of the resume the job's Resume tab shows.
export function resumePdfAddress(postingId: number): string {
  return `/jobs/${String(postingId)}/resume-pdf`;
}

// An address of the Resume tab, with the resume's notes on.
export function withNotes(address: string): string {
  return `${address}&notes=on`;
}

// An address of the Resume tab, with the resume alone at the size it prints.
export function withFullSize(address: string): string {
  return `${address}&size=full`;
}

// The page on which the owner replaces a job's posting.
export function replaceAddress(
  postingId: number,
  page = FIRST_PAGE,
  view?: JobsView,
): string {
  return withParameters(
    `/jobs/${String(postingId)}/replace`,
    jobParameters(view, page),
  );
}

// The next two read the hidden fields of a form on a job's page: `openedFrom`
// is the list the address names, and `view` the one the link back names.
export function jobAddressFromForm(
  postingId: number,
  formData: FormData,
  tab: JobTab,
): string {
  return jobAddress(
    postingId,
    readPageNumber(readFormText(formData.get("page"))),
    tab,
    findJobsView(readFormText(formData.get("openedFrom"))),
  );
}

export function listAddressFromForm(formData: FormData): string {
  return viewAddress(
    readJobsView(readFormText(formData.get("view"))),
    readPageNumber(readFormText(formData.get("page"))),
  );
}
