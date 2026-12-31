import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { isFilled } from "@job-finder/utilities/text-checks";

// A job or a project of the bank that gives bullets to a resume.
export type BankEntry = {
  // The job's id in the file, or the project's name.
  readonly key: string;
  readonly isJob: boolean;
  // A job's role or a project's name.
  readonly heading: string;
  // A job's company with its location. Absent for a project.
  readonly company?: string;
  // The months of a job. Null for a project.
  readonly dates: string | null;
  readonly bullets: readonly ResumeBullet[];
};

type Job = ResumeBank["work"][number];

const YEAR_LENGTH = 4;
const WITH_MONTH = /^\d{4}-(?:0[1-9]|1[0-2])/;
const MONTH_AND_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

// "March 2022", or the year alone of a date that holds no month.
function monthOf(date: string | undefined): string | undefined {
  if (!isFilled(date)) {
    return undefined;
  }
  const month = WITH_MONTH.exec(date)?.[0];
  return month === undefined
    ? date.slice(0, YEAR_LENGTH)
    : MONTH_AND_YEAR.format(new Date(month));
}

// One month alone for a job that starts and ends in it, or has only an end.
// Null for a job with no dates.
export function datesOf({ startDate, endDate }: Job): string | null {
  const start = monthOf(startDate);
  if (start === undefined) {
    return monthOf(endDate) ?? null;
  }
  const end = monthOf(endDate) ?? "Present";
  return start === end ? start : `${start} – ${end}`;
}

export function companyLineOf({ name, location }: Job): string {
  return isFilled(location) ? `${name}, ${location}` : name;
}

// The latest start first, then those with no start date, in the file's order.
export function latestStartFirst(jobs: readonly Job[]): readonly Job[] {
  return jobs.toSorted((first, second) =>
    (second.startDate ?? "").localeCompare(first.startDate ?? ""),
  );
}

// The jobs that are not one line, the latest start first, then the projects in
// the file's order.
export function bankEntriesOf(bank: ResumeBank): readonly BankEntry[] {
  const jobs = latestStartFirst(
    bank.work.filter(({ isOneLine }) => !isOneLine),
  );
  return [
    ...jobs.map((job) => ({
      key: job.id,
      isJob: true,
      heading: job.position,
      company: companyLineOf(job),
      dates: datesOf(job),
      bullets: job.bullets,
    })),
    ...bank.projects.map((project) => ({
      key: project.name,
      isJob: false,
      heading: project.name,
      dates: null,
      bullets: project.bullets,
    })),
  ];
}
