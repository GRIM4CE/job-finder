import { calendarDateText } from "@job-finder/utilities/time-formatting";

export type WeekDetail = {
  // The Sunday, or the day on the 2 weeks range, as `weekStart` writes it.
  readonly start: string;
  readonly isDay: boolean;
  readonly sent: number;
  readonly liveInterviews: number;
  readonly rejections: number;
  // Of the rejections, how many moved from Interviewing.
  readonly rejectionsAfterInterview: number;
};

function weekdayText(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

function rejectionsText(week: WeekDetail): string {
  const noun = week.rejections === 1 ? "rejection" : "rejections";
  const after =
    week.rejectionsAfterInterview > 0
      ? ` (${String(week.rejectionsAfterInterview)} after an interview)`
      : "";
  return `${String(week.rejections)} ${noun}${after}`;
}

export function weekDetailText(week: WeekDetail): string {
  const date = calendarDateText(week.start);
  const name = week.isDay
    ? `${weekdayText(week.start)} ${date}`
    : `Week of ${date}`;
  const noun = week.liveInterviews === 1 ? "interview" : "interviews";
  return `${name}: ${String(week.sent)} sent, ${String(week.liveInterviews)} ${noun} live, ${rejectionsText(week)}.`;
}
