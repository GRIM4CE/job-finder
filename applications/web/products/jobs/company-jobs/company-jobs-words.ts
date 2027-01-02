import type { ScoredCompanyJob } from "@job-finder/database/company-job-queries";
import { listedNames } from "@job-finder/utilities/sentence-words";
import { calendarDay } from "@job-finder/utilities/time-formatting";
import { daysAgoText } from "../company-applications/application-line-text";
import { statusName } from "../views/jobs-views";

const SCORES_ON_A_CARD = 3;
const ROWS_ON_A_PAGE = 5;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;
const WEEKS_FROM_DAYS = 14;
const MONTHS_FROM_DAYS = 60;
const YEARS_FROM_DAYS = 730;

// Empty for no job, so that the card's line keeps its place.
export function otherScoresText(
  jobs: readonly Pick<ScoredCompanyJob, "worth_applying">[],
): string {
  const scores = jobs
    .map((job) => job.worth_applying)
    .toSorted((first, second) => second - first)
    .slice(0, SCORES_ON_A_CARD);
  if (scores.length === 0) {
    return "";
  }
  const lead = scores.length === 1 ? "Another job here" : "Other jobs here";
  return `${lead} scored ${listedNames(scores.map(String))}.`;
}

// Calendar days in the time zone, as the line about an application counts them.
export function howLongAgoText(
  time: string,
  now: Date,
  timeZone: string,
): string {
  const days =
    calendarDay(now, timeZone) - calendarDay(new Date(time), timeZone);
  if (days < WEEKS_FROM_DAYS) {
    return daysAgoText(time, now, timeZone);
  }
  if (days < MONTHS_FROM_DAYS) {
    return `${String(Math.floor(days / DAYS_PER_WEEK))} weeks ago`;
  }
  return days < YEARS_FROM_DAYS
    ? `${String(Math.floor(days / DAYS_PER_MONTH))} months ago`
    : `${String(Math.floor(days / DAYS_PER_YEAR))} years ago`;
}

export type CompanyJobRow = ScoredCompanyJob & { readonly stateText: string };

// The five newest, in the query's order. A job with no status was only seen.
export function companyJobRowsOf(
  jobs: readonly ScoredCompanyJob[],
  now: Date,
  timeZone: string,
): CompanyJobRow[] {
  return jobs.slice(0, ROWS_ON_A_PAGE).map((job) => {
    const at = job.status_event_at ?? job.first_seen_at;
    const state = statusName(job.status ?? "seen");
    return {
      ...job,
      stateText: `${state} ${howLongAgoText(at, now, timeZone)}`,
    };
  });
}
