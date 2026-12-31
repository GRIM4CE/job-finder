import { isKnownBoardJob } from "@job-finder/database/add-board-posting";
import { insertBoardJob } from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import type { HimalayasClient } from "@job-finder/himalayas-client/himalayas-client";
import {
  findHimalayasJobs,
  type HimalayasJob,
  isPastDate,
  searchTermsOf,
} from "@job-finder/himalayas-client/read-himalayas-jobs";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { checkSalary } from "@job-finder/posting-filter/salary-rule";
import { isTitleWanted } from "@job-finder/posting-sorting/title-rules";
import { trimmedText } from "@job-finder/utilities/text-checks";

type CheckHimalayasDependencies = {
  readonly himalayasClient: HimalayasClient;
};

const VOLUNTEER = "Volunteer";

// Undefined when there is nothing to search for, or nobody to sort what a
// search finds.
function searchOf(database: Database) {
  const profile = findLatestProfileVersion(database);
  const picks = profile === undefined ? undefined : picksOf(profile);
  const bank = readNewestBank(database);
  if (picks === undefined || bank === undefined) {
    return undefined;
  }
  const terms = searchTermsOf([
    ...picks.rolesWanted,
    ...picks.technologiesWanted,
  ]);
  return terms.length === 0
    ? undefined
    : { terms, country: trimmedText(bank.location.countryCode) };
}

function isPaidTooLittle(
  job: HimalayasJob,
  profile: ProfileVersionRow | undefined,
): boolean {
  const details = {
    isOpen: true,
    locationText: job.locationText,
    salary: job.salary,
    description: job.description,
    industry: undefined,
    postedAt: undefined,
  };
  return checkSalary(details, profile).outcome === "filtered";
}

// The free rules, before anything is stored or any model reads the job.
function isWanted(database: Database, job: HimalayasJob, now: Date): boolean {
  return (
    !isPastDate(job, now) &&
    job.employmentType !== VOLUNTEER &&
    isTitleWanted(job.title) &&
    !isPaidTooLittle(job, findLatestProfileVersion(database)) &&
    !isKnownBoardJob(database, job, now)
  );
}

function storeWantedJobs(
  database: Database,
  jobs: readonly HimalayasJob[],
  now: Date,
): void {
  for (const job of jobs) {
    if (isWanted(database, job, now)) {
      insertBoardJob(
        database,
        {
          board: "himalayas",
          boardKey: job.guid,
          url: job.url,
          title: job.title,
          company: job.company,
          locationText: job.locationText,
          salary: job.salary,
          description: job.description,
          // Himalayas says when a job was last updated, not when it was posted.
          postedAt: undefined,
        },
        now,
      );
    }
  }
}

// The timed check of Himalayas: it searches for what the owner wants and keeps
// the jobs that pass the free rules, each to be sorted. A search that fails
// keeps what was found before it and fails the task, which is tried again.
export function createCheckHimalayas({
  himalayasClient,
}: CheckHimalayasDependencies) {
  return async function checkHimalayasTask(
    database: Database,
    now: Date,
  ): Promise<void> {
    const search = searchOf(database);
    if (search === undefined) {
      return;
    }
    const { jobs, failure } = await findHimalayasJobs(himalayasClient, {
      ...search,
      now,
    });
    storeWantedJobs(database, jobs, now);
    if (failure !== undefined) {
      throw failure;
    }
  };
}
