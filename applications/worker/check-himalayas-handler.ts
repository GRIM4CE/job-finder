import { isKnownBoardJob } from "@job-finder/database/add-board-posting";
import { insertBoardJob } from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { findLatestProfileVersion } from "@job-finder/database/profile-version-queries";
import type { HimalayasClient } from "@job-finder/himalayas-client/himalayas-client";
import {
  findHimalayasJobs,
  type HimalayasJob,
  isPastDate,
  searchTermsOf,
} from "@job-finder/himalayas-client/read-himalayas-jobs";
import { isTitleWanted } from "@job-finder/posting-sorting/title-rules";
import { trimmedText } from "@job-finder/utilities/text-checks";
import { findBoardSearch, isPaidTooLittle } from "./board-rules.ts";

type CheckHimalayasDependencies = {
  readonly himalayasClient: HimalayasClient;
};

const VOLUNTEER = "Volunteer";
// Himalayas says when a job was last updated, not when it was posted.
const POSTED_AT = undefined;

function searchOf(database: Database) {
  const search = findBoardSearch(database);
  return search === undefined
    ? undefined
    : {
        terms: searchTermsOf(search.entries),
        country: trimmedText(search.bank.location.countryCode),
      };
}

// The free rules, before anything is stored or any model reads the job.
function isWanted(database: Database, job: HimalayasJob, now: Date): boolean {
  return (
    !isPastDate(job, now) &&
    job.employmentType !== VOLUNTEER &&
    isTitleWanted(job.title) &&
    !isPaidTooLittle(job, findLatestProfileVersion(database)) &&
    !isKnownBoardJob(database, { ...job, postedAt: POSTED_AT }, now)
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
          postedAt: POSTED_AT,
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
