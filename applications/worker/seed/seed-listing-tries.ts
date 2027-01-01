import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import {
  insertListingTry,
  type ListingTryOutcome,
} from "@job-finder/database/listing-try-queries";
import { daysBefore, hoursAfter } from "@job-finder/utilities/moments";
import { type ReadPostingSpec, seedReadPosting } from "./seed-read-posting.ts";
import { HOURS_PER_DAY } from "./seed-time.ts";

// Every company of these jobs starts with this, and no other job's does.
export const TRIED_COMPANY = "Pebblebrook";

const HTTP_TOO_MANY = 429;
const REFUSAL_BYTES = 1500;
const DAYS_PER_WEEK = 7;
const DAYS_OLD = 30;
// With the extra hour a seeded posting is given, first seen 30 days ago.
const HOURS_OLD = DAYS_OLD * HOURS_PER_DAY - 1;
const FIRST_JOB_NUMBER = 9_500_000;

type Site = "linkedin" | "built_in";

// "board" is a job read on the company's board, with no page asked for.
type Ending = "read" | "readAtSecond" | "notRead" | "board";

const OUTCOMES: Readonly<Record<Ending, readonly ListingTryOutcome[]>> = {
  read: ["read"],
  readAtSecond: ["refused", "read"],
  notRead: ["refused", "refused"],
  board: [],
};

// How many jobs of one week ended each way.
type WeekJobs = {
  readonly read: number;
  readonly readAtSecond: number;
  readonly notRead: number;
  readonly board: number;
  readonly builtInRead: number;
  readonly builtInReadAtSecond: number;
};

// This week first, as the card's rows are.
const WEEKS: readonly WeekJobs[] = [
  {
    read: 4,
    readAtSecond: 12,
    notRead: 15,
    board: 9,
    builtInRead: 5,
    builtInReadAtSecond: 0,
  },
  {
    read: 6,
    readAtSecond: 13,
    notRead: 9,
    board: 11,
    builtInRead: 7,
    builtInReadAtSecond: 1,
  },
  {
    read: 19,
    readAtSecond: 7,
    notRead: 4,
    board: 8,
    builtInRead: 6,
    builtInReadAtSecond: 0,
  },
  {
    read: 24,
    readAtSecond: 2,
    notRead: 1,
    board: 10,
    builtInRead: 4,
    builtInReadAtSecond: 0,
  },
];

type Job = {
  readonly number: number;
  readonly site: Site;
  readonly ending: Ending;
  // When it was tried, or read on the board.
  readonly at: Date;
};

function addressOf({ site, number }: Job): string {
  return site === "linkedin"
    ? `https://www.linkedin.com/jobs/view/${String(number)}/`
    : `https://builtin.com/job/web-developer/${String(number)}`;
}

function specOf(job: Job): ReadPostingSpec {
  const common = {
    company: `${TRIED_COMPANY} ${String(job.number)}`,
    title: "Web Developer",
    location: "Remote, United States",
    hoursOld: HOURS_OLD,
    address: addressOf(job),
    readAt: job.at.toISOString(),
  };
  if (job.ending === "notRead") {
    return {
      ...common,
      isListingMissing: true,
      listingError: siteAnsweredMessage(HTTP_TOO_MANY),
    };
  }
  if (job.ending !== "board") {
    return common;
  }
  const url = `https://boards.greenhouse.io/pebblebrook/jobs/${String(job.number)}`;
  return { ...common, companyBoard: { url, postedHoursOld: HOURS_OLD } };
}

// Every other refusal names a wait.
function seedTries(database: Database, postingId: number, job: Job): void {
  for (const [index, outcome] of OUTCOMES[job.ending].entries()) {
    const isRefused = outcome === "refused";
    const isWaitNamed = isRefused && job.number % 2 === 0;
    insertListingTry(database, {
      postingId,
      site: job.site,
      tryNumber: index + 1,
      outcome,
      status: isRefused ? HTTP_TOO_MANY : undefined,
      answerBytes: isRefused ? REFUSAL_BYTES : undefined,
      retryAfter: isWaitNamed ? hoursAfter(job.at, 1).toISOString() : undefined,
      triedAt: job.at.toISOString(),
    });
  }
}

function kindsOf(week: WeekJobs) {
  return [
    { site: "linkedin", ending: "read", count: week.read },
    { site: "linkedin", ending: "readAtSecond", count: week.readAtSecond },
    { site: "linkedin", ending: "notRead", count: week.notRead },
    { site: "linkedin", ending: "board", count: week.board },
    { site: "built_in", ending: "read", count: week.builtInRead },
    {
      site: "built_in",
      ending: "readAtSecond",
      count: week.builtInReadAtSecond,
    },
  ] as const;
}

function jobsAsOf(now: Date): Job[] {
  const jobs = WEEKS.flatMap((week, index) => {
    const at = daysBefore(now, index * DAYS_PER_WEEK);
    return kindsOf(week).flatMap(({ site, ending, count }) =>
      Array.from({ length: count }, () => ({ site, ending, at })),
    );
  });
  return jobs.map((job, index) => ({
    ...job,
    number: FIRST_JOB_NUMBER + index,
  }));
}

// Four weeks of tries, for the card Job pages. No list of jobs shows them.
export function seedListingTries(
  database: Database,
  profileVersionId: number,
  now: Date,
): void {
  runInTransaction(database, () => {
    for (const job of jobsAsOf(now)) {
      const { id } = seedReadPosting(database, profileVersionId, specOf(job));
      seedTries(database, id, job);
    }
  });
}
