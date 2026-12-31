import {
  shortDateText,
  weekStart,
} from "@job-finder/utilities/time-formatting";

export type JobWeek<Job> = {
  // The week's Sunday, as "2026-12-13".
  readonly start: string;
  readonly jobs: readonly Job[];
};

export function groupByWeek<Job>(
  jobs: readonly Job[],
  dateOf: (job: Job) => string,
  timeZone: string,
): readonly JobWeek<Job>[] {
  const weeks = Map.groupBy(jobs, (job) => weekStart(dateOf(job), timeZone));
  return [...weeks].map(([start, weekJobs]) => ({ start, jobs: weekJobs }));
}

export function weekLabelText(start: string): string {
  return `Week of Sunday, ${shortDateText(start, "UTC")}`;
}
