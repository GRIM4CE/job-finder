// Server and client files both import this, so it has no "use client" or "use
// server".
import {
  calendarDateText,
  readZoneParts,
  shortDateText,
} from "@job-finder/utilities/time-formatting";

export type AnalyticsRange =
  "two-weeks" | "month" | "three-months" | "six-months" | "year";

export const ANALYTICS_RANGES: readonly AnalyticsRange[] = [
  "two-weeks",
  "month",
  "three-months",
  "six-months",
  "year",
];

export const RANGE_WEEK_COUNTS: Readonly<Record<AnalyticsRange, number>> = {
  "two-weeks": 2,
  month: 4,
  "three-months": 13,
  "six-months": 26,
  year: 52,
};

const DEFAULT_RANGE: AnalyticsRange = "two-weeks";

// The shortest range shows days, not weeks.
export function isDayRange(range: AnalyticsRange): boolean {
  return range === "two-weeks";
}

export function readAnalyticsRange(
  value: string | string[] | undefined,
): AnalyticsRange {
  return ANALYTICS_RANGES.find((range) => range === value) ?? DEFAULT_RANGE;
}

// The default leaves the parameter out, as the contract has it.
export function rangeAddress(range: AnalyticsRange): string {
  return range === DEFAULT_RANGE ? "/analytics" : `/analytics?range=${range}`;
}

export function rangeDatesText(
  firstWeekStart: string,
  now: Date,
  timeZone: string,
): string {
  const firstYear = firstWeekStart.slice(0, "2026".length);
  const isEarlierYear = Number(firstYear) < readZoneParts(now, timeZone).year;
  const first = isEarlierYear
    ? `${calendarDateText(firstWeekStart)}, ${firstYear}`
    : calendarDateText(firstWeekStart);
  return `${first} to ${shortDateText(now.toISOString(), timeZone)}`;
}
