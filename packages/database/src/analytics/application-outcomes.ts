import { calendarDay, weekStart } from "@job-finder/utilities/time-formatting";
import type { StatusEventRow } from "../jobs/saved-job-queries.ts";
import type { ApplicationHistory } from "./application-history-queries.ts";

export type OutcomeStanding = {
  readonly interviewing: number;
  readonly offer: number;
  readonly accepted: number;
  readonly applied: number;
  readonly noResponse: number;
  readonly withdrawn: number;
  readonly rejectedAfterInterview: number;
  readonly rejectedWithoutInterview: number;
};

export type OutcomeSummary = {
  readonly sent: number;
  readonly waiting: number;
  readonly replied: number;
  readonly interviewed: number;
  readonly offered: number;
  readonly rejected: number;
  readonly standing: OutcomeStanding;
  // Calendar days from the application to the first reply, one for each
  // application that replied.
  readonly replyDays: readonly number[];
};

const REPLY_STATUSES: readonly string[] = ["interviewing", "offer", "rejected"];

function movesAfterApplying(
  history: ApplicationHistory,
): readonly StatusEventRow[] {
  const appliedIndex = history.moves.findIndex(
    (move) => move.to_status === "applied",
  );
  return history.moves.slice(appliedIndex + 1);
}

function wasRejectedAfterInterview(history: ApplicationHistory): boolean {
  const latestRejection = history.moves.findLast(
    (move) => move.to_status === "rejected",
  );
  return latestRejection?.from_status === "interviewing";
}

function standingOf(histories: readonly ApplicationHistory[]): OutcomeStanding {
  const countNow = (status: string) =>
    histories.filter((history) => history.status === status).length;
  const rejected = histories.filter((history) => history.status === "rejected");
  const rejectedAfterInterview = rejected.filter(wasRejectedAfterInterview);
  return {
    interviewing: countNow("interviewing"),
    offer: countNow("offer"),
    accepted: countNow("accepted"),
    applied: countNow("applied"),
    noResponse: countNow("no_response"),
    withdrawn: countNow("withdrawn"),
    rejectedAfterInterview: rejectedAfterInterview.length,
    rejectedWithoutInterview: rejected.length - rejectedAfterInterview.length,
  };
}

function firstReplyDays(
  history: ApplicationHistory,
  timeZone: string,
): number | undefined {
  const reply = movesAfterApplying(history).find((move) =>
    REPLY_STATUSES.includes(move.to_status),
  );
  return reply === undefined
    ? undefined
    : calendarDay(new Date(reply.at), timeZone) -
        calendarDay(new Date(history.appliedAt), timeZone);
}

function hasMoveTo(history: ApplicationHistory, status: string): boolean {
  return movesAfterApplying(history).some((move) => move.to_status === status);
}

// firstWeekStart is the Sunday of the range's first week, as "2026-12-13".
export function summarizeOutcomes(
  histories: readonly ApplicationHistory[],
  firstWeekStart: string,
  timeZone: string,
): OutcomeSummary {
  const kept = histories.filter(
    (history) => weekStart(history.appliedAt, timeZone) >= firstWeekStart,
  );
  const replyDays = kept.flatMap((history) => {
    const days = firstReplyDays(history, timeZone);
    return days === undefined ? [] : [days];
  });
  const standing = standingOf(kept);
  return {
    sent: kept.length,
    waiting: standing.applied,
    replied: replyDays.length,
    interviewed: kept.filter((history) => hasMoveTo(history, "interviewing"))
      .length,
    offered: kept.filter((history) => hasMoveTo(history, "offer")).length,
    rejected:
      standing.rejectedAfterInterview + standing.rejectedWithoutInterview,
    standing,
    replyDays,
  };
}
