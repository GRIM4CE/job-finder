import type { CompanyApplication } from "@job-finder/database/company-application-queries";
import {
  calendarDay,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { statusName } from "../views/jobs-views";

export type ApplicationLineWords = {
  readonly lead: string;
  readonly trail: string;
};

// A calendar day in the time zone, never 24 hours: an application at 23:30
// is "yesterday" at 00:30. Over a month it still reads in days.
function daysAgoText(appliedAt: string, now: Date, timeZone: string): string {
  const days =
    calendarDay(now, timeZone) - calendarDay(new Date(appliedAt), timeZone);
  if (days <= 0) {
    return "today";
  }
  return days === 1 ? "yesterday" : `${String(days)} days ago`;
}

// The title sits between the two parts, as a link. With no move to Applied,
// such as a job moved straight to Interviewing, there is no time to give.
export function applicationLineWords(
  appliedAt: string | null,
  now: Date,
  timeZone: string,
): ApplicationLineWords {
  return {
    lead: "You applied to",
    trail:
      appliedAt === null
        ? "here."
        : `here ${daysAgoText(appliedAt, now, timeZone)}.`,
  };
}

const HOW_IT_ENDED: Readonly<Record<string, string>> = {
  no_response: "got no response",
  rejected: "were rejected",
  withdrawn: "withdrew",
};

// A job closed without a move to Applied says how it was closed instead.
export function postedAgainText(
  application: Pick<
    CompanyApplication,
    "status" | "applied_at" | "status_event_at"
  >,
  timeZone: string,
): string {
  const ending = HOW_IT_ENDED[application.status];
  if (application.applied_at === null || ending === undefined) {
    return `Posted again. You closed it as ${statusName(application.status)} on ${shortDateText(application.status_event_at, timeZone)}.`;
  }
  return `Posted again. You applied on ${shortDateText(application.applied_at, timeZone)} and ${ending}.`;
}

export function dismissedBeforeText(
  dismissedAt: string,
  timeZone: string,
): string {
  return `Posted again. You dismissed it on ${shortDateText(dismissedAt, timeZone)}.`;
}
