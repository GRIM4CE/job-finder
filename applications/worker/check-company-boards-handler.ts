import { insertBoardJob } from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
import { findCompanyBoardJobs } from "@job-finder/company-board-client/read-collection";
import { ownerHomeOf } from "@job-finder/portfolio-client/owner-home";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { findBoardSearch } from "./board-rules.ts";

type CheckCompanyBoardsDependencies = {
  readonly companyBoardClient: CompanyBoardClient;
};

const MOST_NEW_JOBS = 200;

type Found = Awaited<ReturnType<typeof findCompanyBoardJobs>>;

function homeCountryOf(bank: ResumeBank) {
  const { country } = ownerHomeOf(bank);
  return country === undefined
    ? undefined
    : { code: bank.location.countryCode.trim(), name: country };
}

// What the collection says of a job: its full text, pay and posted time come
// from the company's own board, at the job's sort.
function storeNewJobs(database: Database, jobs: Found, now: Date): void {
  let storedCount = 0;
  for (const job of jobs) {
    if (storedCount === MOST_NEW_JOBS) {
      return;
    }
    const isStored = insertBoardJob(
      database,
      {
        board: "company_board",
        boardKey: job.url,
        url: job.url,
        title: job.title,
        company: job.company,
        locationText: job.locationText,
        salary: undefined,
        description: undefined,
        postedAt: undefined,
      },
      now,
    );
    if (isStored) {
      storedCount += 1;
    }
  }
}

// The timed check of companies' boards: it reads the whole public collection of
// them and keeps the newest jobs that pass the free rules, each to be sorted. A
// read that fails stores nothing and fails the task, which is tried again.
export function createCheckCompanyBoards({
  companyBoardClient,
}: CheckCompanyBoardsDependencies) {
  return async function checkCompanyBoardsTask(
    database: Database,
    now: Date,
  ): Promise<void> {
    const search = findBoardSearch(database);
    if (search === undefined) {
      return;
    }
    const jobs = await findCompanyBoardJobs(companyBoardClient, {
      now,
      country: homeCountryOf(search.bank),
    });
    storeNewJobs(database, jobs, now);
  };
}
