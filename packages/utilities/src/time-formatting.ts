const MILLISECONDS_PER_DAY = 86_400_000;
const MILLISECONDS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const DAYS_WITH_A_WEEKDAY_NAME = 6;
const DAYS_PER_WEEK = 7;
/** Day 0 of calendarDay, January 1, 1970, was a Thursday. */
const DAYS_FROM_SUNDAY_TO_DAY_ZERO = 4;
const LOCALE = "en-US";

export type ZoneParts = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
};

export type WeekdayAndClock = {
  readonly day: string;
  readonly clock: string;
};

/** Returns the time zone of this machine, the one place it is read. */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Reads the date and time of a moment in a time zone, the one place a zone's date is read. */
export function readZoneParts(moment: Date, timeZone: string): ZoneParts {
  const parts = new Intl.DateTimeFormat(LOCALE, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(moment);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

/** Writes a time as a short date, such as "Dec 4". */
export function shortDateText(time: string, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    month: "short",
    day: "numeric",
    timeZone,
  }).format(new Date(time));
}

/** Writes a calendar date such as "2026-11-23" as a short date, in UTC so no zone shifts the day. */
export function calendarDateText(date: string): string {
  return shortDateText(`${date}T12:00:00Z`, "UTC");
}

/** Counts the calendar days from January 1, 1970 to a moment in a time zone. */
export function calendarDay(moment: Date, timeZone: string): number {
  const { year, month, day } = readZoneParts(moment, timeZone);
  return Date.UTC(year, month - 1, day) / MILLISECONDS_PER_DAY;
}

/** Returns the Sunday of a time's week in a time zone, as "2026-12-13". */
export function weekStart(time: string, timeZone: string): string {
  const day = calendarDay(new Date(time), timeZone);
  const daysSinceSunday = (day + DAYS_FROM_SUNDAY_TO_DAY_ZERO) % DAYS_PER_WEEK;
  return new Date((day - daysSinceSunday) * MILLISECONDS_PER_DAY)
    .toISOString()
    .slice(0, "2026-12-13".length);
}

/** Writes the day of a time as "today", "yesterday" or a short date. */
export function dayText(time: string, now: Date, timeZone: string): string {
  const daysAgo =
    calendarDay(now, timeZone) - calendarDay(new Date(time), timeZone);
  if (daysAgo === 0) {
    return "today";
  }
  return daysAgo === 1 ? "yesterday" : shortDateText(time, timeZone);
}

/** Writes how long ago a time was, such as "5 min ago", "3 h ago" or a short date. */
export function elapsedTimeText(
  time: string,
  now: Date,
  timeZone: string,
): string {
  const minutes = Math.floor(
    (now.getTime() - new Date(time).getTime()) / MILLISECONDS_PER_MINUTE,
  );
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < MINUTES_PER_HOUR) {
    return `${String(minutes)} min ago`;
  }
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return hours < HOURS_PER_DAY
    ? `${String(hours)} h ago`
    : shortDateText(time, timeZone);
}

/** Writes the clock time of a moment in a time zone on 24 hours, such as "16:18". */
function clockText(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(moment);
}

/** Writes a time as a date and a clock time, such as "Dec 4, 2026 at 16:18". */
export function dateAndClockText(time: string, timeZone: string): string {
  const moment = new Date(time);
  const date = new Intl.DateTimeFormat(LOCALE, {
    dateStyle: "medium",
    timeZone,
  }).format(moment);
  return `${date} at ${clockText(moment, timeZone)}`;
}

/** Writes the weekday and clock time of a time, or the short date when it is over six days old. */
export function weekdayAndClockText(
  time: string,
  now: Date,
  timeZone: string,
): WeekdayAndClock {
  const moment = new Date(time);
  const daysAgo = calendarDay(now, timeZone) - calendarDay(moment, timeZone);
  const day =
    daysAgo > DAYS_WITH_A_WEEKDAY_NAME
      ? shortDateText(time, timeZone)
      : new Intl.DateTimeFormat(LOCALE, {
          weekday: "long",
          timeZone,
        }).format(moment);
  return { day, clock: clockText(moment, timeZone) };
}
