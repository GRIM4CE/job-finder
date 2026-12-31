import { calendarDay, weekStart } from "@job-finder/utilities/time-formatting";
import { daysAfter } from "@job-finder/utilities/moments";
import type { ApplicationHistory } from "./application-history-queries.ts";

const DAYS_PER_WEEK = 7;

function addDays(date: string, days: number): string {
  const moment = daysAfter(new Date(`${date}T00:00:00.000Z`), days);
  return moment.toISOString().slice(0, date.length);
}

// Counting back in calendar days, not hours, keeps a clock change from moving
// the first day of a week.
export function weekStartsEndingNow(
  count: number,
  now: Date,
  timeZone: string,
): string[] {
  const thisWeekStart = weekStart(now.toISOString(), timeZone);
  return Array.from({ length: count }, (_unused, index) =>
    addDays(thisWeekStart, -(count - 1 - index) * DAYS_PER_WEEK),
  );
}

export function countApplicationsByWeek(
  histories: readonly ApplicationHistory[],
  weekStarts: readonly string[],
  timeZone: string,
): number[] {
  const counts = new Map<string, number>(weekStarts.map((start) => [start, 0]));
  for (const history of histories) {
    const start = weekStart(history.appliedAt, timeZone);
    const count = counts.get(start);
    if (count !== undefined) {
      counts.set(start, count + 1);
    }
  }
  return weekStarts.map((start) => counts.get(start) ?? 0);
}

function firstDayOfWeek(now: Date, timeZone: string): number {
  return calendarDay(
    new Date(`${weekStart(now.toISOString(), timeZone)}T00:00:00Z`),
    "UTC",
  );
}

// The days of the last `weekCount` weeks, oldest first: the Sunday of the
// oldest week to the Saturday of this one, so days after today are included.
export function dayStartsEndingThisWeek(
  weekCount: number,
  now: Date,
  timeZone: string,
): string[] {
  const oldestWeekStart = addDays(
    weekStart(now.toISOString(), timeZone),
    -(weekCount - 1) * DAYS_PER_WEEK,
  );
  return Array.from({ length: weekCount * DAYS_PER_WEEK }, (_unused, index) =>
    addDays(oldestWeekStart, index),
  );
}

// 0 on Sunday, 6 on Saturday.
export function daysIntoWeek(now: Date, timeZone: string): number {
  return calendarDay(now, timeZone) - firstDayOfWeek(now, timeZone);
}

type DayWindow = {
  // The calendar day of the first day.
  readonly first: number;
  readonly dayCount: number;
  // The index of today within the days.
  readonly todayIndex: number;
};

function dayWindow(weekCount: number, now: Date, timeZone: string): DayWindow {
  const first = firstDayOfWeek(now, timeZone) - (weekCount - 1) * DAYS_PER_WEEK;
  return {
    first,
    dayCount: weekCount * DAYS_PER_WEEK,
    todayIndex: calendarDay(now, timeZone) - first,
  };
}

// Days after today stay 0.
export function countApplicationsByDay(
  histories: readonly ApplicationHistory[],
  now: Date,
  timeZone: string,
  weekCount: number,
): number[] {
  const { first, dayCount, todayIndex } = dayWindow(weekCount, now, timeZone);
  const counts = Array.from({ length: dayCount }, () => 0);
  for (const history of histories) {
    const index = calendarDay(new Date(history.appliedAt), timeZone) - first;
    if (index >= 0 && index <= todayIndex) {
      counts[index] = (counts[index] ?? 0) + 1;
    }
  }
  return counts;
}

type Stay = { readonly first: number; readonly last: number };

// A move to Interviewing starts a stay that runs until the next move. It
// covers every period from the one it began in to the one the next move fell
// in, so a move at a period's very start still belongs to that period.
function interviewingStays(
  history: ApplicationHistory,
  periodOf: (time: string) => number,
): Stay[] {
  return history.moves.flatMap((move, index) => {
    if (move.to_status !== "interviewing") {
      return [];
    }
    const next = history.moves[index + 1];
    return [
      {
        first: periodOf(move.at),
        last: next === undefined ? Infinity : periodOf(next.at),
      },
    ];
  });
}

// A job counts once in a period however many stays touch it.
function countLiveInterviews(
  histories: readonly ApplicationHistory[],
  periods: readonly number[],
  periodOf: (time: string) => number,
): number[] {
  const allStays = histories.map((history) =>
    interviewingStays(history, periodOf),
  );
  return periods.map(
    (period) =>
      allStays.filter((stays) =>
        stays.some((stay) => stay.first <= period && period <= stay.last),
      ).length,
  );
}

function firstDayOfWeekOf(time: string, timeZone: string): number {
  return Date.parse(`${weekStart(time, timeZone)}T00:00:00.000Z`);
}

export function countLiveInterviewsByWeek(
  histories: readonly ApplicationHistory[],
  weekStarts: readonly string[],
  timeZone: string,
): number[] {
  return countLiveInterviews(
    histories,
    weekStarts.map((start) => Date.parse(`${start}T00:00:00.000Z`)),
    (time) => firstDayOfWeekOf(time, timeZone),
  );
}

// Days after today stay 0.
export function countLiveInterviewsByDay(
  histories: readonly ApplicationHistory[],
  now: Date,
  timeZone: string,
  weekCount: number,
): number[] {
  const { first, dayCount, todayIndex } = dayWindow(weekCount, now, timeZone);
  const days = Array.from(
    { length: todayIndex + 1 },
    (_unused, index) => index,
  );
  const counts = countLiveInterviews(
    histories,
    days.map((index) => first + index),
    (time) => calendarDay(new Date(time), timeZone),
  );
  return Array.from(
    { length: dayCount },
    (_unused, index) => counts[index] ?? 0,
  );
}

export type RejectionCount = {
  readonly rejections: number;
  // Rejections that moved from Interviewing.
  readonly afterInterview: number;
};

export const NO_REJECTIONS: RejectionCount = {
  rejections: 0,
  afterInterview: 0,
};

// A job rejected twice in a period counts twice.
function countRejections<Period>(
  histories: readonly ApplicationHistory[],
  periods: readonly Period[],
  periodOf: (time: string) => Period,
): RejectionCount[] {
  const counts = new Map<Period, RejectionCount>();
  for (const history of histories) {
    for (const move of history.moves.filter(
      (candidate) => candidate.to_status === "rejected",
    )) {
      const period = periodOf(move.at);
      const count = counts.get(period) ?? NO_REJECTIONS;
      counts.set(period, {
        rejections: count.rejections + 1,
        afterInterview:
          count.afterInterview + (move.from_status === "interviewing" ? 1 : 0),
      });
    }
  }
  return periods.map((period) => counts.get(period) ?? NO_REJECTIONS);
}

export function countRejectionsByWeek(
  histories: readonly ApplicationHistory[],
  weekStarts: readonly string[],
  timeZone: string,
): RejectionCount[] {
  return countRejections(histories, weekStarts, (time) =>
    weekStart(time, timeZone),
  );
}

// Days after today stay 0.
export function countRejectionsByDay(
  histories: readonly ApplicationHistory[],
  now: Date,
  timeZone: string,
  weekCount: number,
): RejectionCount[] {
  const { first, dayCount, todayIndex } = dayWindow(weekCount, now, timeZone);
  return countRejections(
    histories,
    Array.from({ length: dayCount }, (_unused, index) => index),
    (time) => calendarDay(new Date(time), timeZone) - first,
  ).map((count, index) => (index <= todayIndex ? count : NO_REJECTIONS));
}
