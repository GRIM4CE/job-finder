import {
  NO_REJECTIONS,
  type RejectionCount,
} from "@job-finder/database/application-counts";
import type { WeeklyColumn } from "@job-finder/design-system/weekly-columns";
import { weekDetailText } from "./week-detail-words";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function monthName(weekStartDate: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${weekStartDate}T12:00:00Z`));
}

const monthOf = (weekStartDate: string): string =>
  weekStartDate.slice(0, "2026-12".length);

// The first week whose Sunday falls in a month carries its name.
export function monthLabels(weekStarts: readonly string[]): string[] {
  return weekStarts.map((weekStartDate, index) =>
    index === 0 ||
    monthOf(weekStartDate) !== monthOf(weekStarts[index - 1] ?? "")
      ? monthName(weekStartDate)
      : "",
  );
}

type WeekColumnsInput = {
  readonly weekStarts: readonly string[];
  readonly counts: readonly number[];
  readonly liveCounts: readonly number[];
  readonly rejectionCounts: readonly RejectionCount[];
  readonly goal: number;
};

export function weekColumns({
  weekStarts,
  counts,
  liveCounts,
  rejectionCounts,
  goal,
}: WeekColumnsInput): WeeklyColumn[] {
  const labels = monthLabels(weekStarts);
  return weekStarts.map((start, index) => {
    const sent = counts[index] ?? 0;
    const liveInterviews = liveCounts[index] ?? 0;
    const { rejections, afterInterview } =
      rejectionCounts[index] ?? NO_REJECTIONS;
    return {
      label: labels[index] ?? "",
      sent,
      liveInterviews,
      rejections,
      isAtGoal: sent >= goal,
      isCurrent: index === weekStarts.length - 1,
      isFuture: false,
      accessibleName: weekDetailText({
        start,
        isDay: false,
        sent,
        liveInterviews,
        rejections,
        rejectionsAfterInterview: afterInterview,
      }),
    };
  });
}

type DayColumnsInput = {
  readonly dayStarts: readonly string[];
  readonly counts: readonly number[];
  readonly liveCounts: readonly number[];
  readonly rejectionCounts: readonly RejectionCount[];
  // 0 for the first day of the week.
  readonly todayIndex: number;
};

export function dayColumns({
  dayStarts,
  counts,
  liveCounts,
  rejectionCounts,
  todayIndex,
}: DayColumnsInput): WeeklyColumn[] {
  return dayStarts.map((start, index) => {
    const sent = counts[index] ?? 0;
    const liveInterviews = liveCounts[index] ?? 0;
    const { rejections, afterInterview } =
      rejectionCounts[index] ?? NO_REJECTIONS;
    return {
      label: DAY_NAMES[index % DAY_NAMES.length] ?? "",
      sent,
      liveInterviews,
      rejections,
      isAtGoal: false,
      isCurrent: index === todayIndex,
      isFuture: index > todayIndex,
      accessibleName: weekDetailText({
        start,
        isDay: true,
        sent,
        liveInterviews,
        rejections,
        rejectionsAfterInterview: afterInterview,
      }),
    };
  });
}
