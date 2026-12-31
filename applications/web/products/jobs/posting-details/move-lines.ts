import type { SavedJobStatus } from "@job-finder/database/saved-job-queries";
import { END_STATUSES } from "@job-finder/database/saved-job-statuses";
import { dayText } from "@job-finder/utilities/time-formatting";
import { statusName } from "../views/jobs-views";

export type MoveLine = {
  readonly text: string;
  readonly variant: "hint" | "status-good" | "status-bad";
};

export type CardDates = {
  readonly timeText: string | undefined;
  readonly moveLines: readonly MoveLine[];
};

export type MovedJob = {
  readonly status: SavedJobStatus;
  readonly closed_from: string | null;
  readonly status_event_at: string;
  readonly applied_at: string | null;
};

const PHASE_WORDS: Readonly<Record<string, string>> = {
  saved: "saving",
  reviewing: "reviewing",
  applied: "applying",
  interviewing: "interviewing",
  offer: "the offer",
};

// A job moved back to one of these is not applied to any more.
const STATUSES_BEFORE_APPLYING: readonly SavedJobStatus[] = [
  "saved",
  "reviewing",
];

function isClosed(status: SavedJobStatus): boolean {
  return END_STATUSES.some((endStatus) => endStatus === status);
}

// The section is named Interviewing, but a date reads as something done.
function datedStatusName(status: SavedJobStatus): string {
  return status === "interviewing" ? "Interviewed" : statusName(status);
}

// Only a row the app did not write has no closed_from.
function statusText(job: MovedJob, day: string): string {
  const phase =
    job.closed_from === null || !isClosed(job.status)
      ? undefined
      : PHASE_WORDS[job.closed_from];
  return phase === undefined
    ? `${datedStatusName(job.status)} ${day}`
    : `${statusName(job.status)} after ${phase}, ${day}`;
}

function statusVariant(status: SavedJobStatus): MoveLine["variant"] {
  if (status === "accepted") {
    return "status-good";
  }
  return status === "rejected" ? "status-bad" : "hint";
}

function statusLineOf(job: MovedJob, now: Date, timeZone: string): MoveLine {
  return {
    text: statusText(job, dayText(job.status_event_at, now, timeZone)),
    variant: statusVariant(job.status),
  };
}

function appliedTextOf(
  job: MovedJob,
  now: Date,
  timeZone: string,
): string | undefined {
  return job.applied_at === null ||
    STATUSES_BEFORE_APPLYING.includes(job.status)
    ? undefined
    : `Applied ${dayText(job.applied_at, now, timeZone)}`;
}

// When the job reached its status, under the day it was applied to, which a
// later move does not hide.
export function moveLinesOf(
  job: MovedJob,
  now: Date,
  timeZone: string,
): readonly MoveLine[] {
  const statusLine = statusLineOf(job, now, timeZone);
  const appliedText = appliedTextOf(job, now, timeZone);
  return appliedText === undefined || job.status === "applied"
    ? [statusLine]
    : [{ text: appliedText, variant: "hint" }, statusLine];
}

// Once a job is applied to, the day applied takes the posted time's place
// beside the posting link.
export function cardDatesOf(
  job: MovedJob,
  postedText: string | undefined,
  now: Date,
  timeZone: string,
): CardDates {
  const appliedText = appliedTextOf(job, now, timeZone);
  const statusLine = statusLineOf(job, now, timeZone);
  return appliedText === undefined
    ? { timeText: postedText, moveLines: [statusLine] }
    : {
        timeText: appliedText,
        moveLines: job.status === "applied" ? [] : [statusLine],
      };
}
