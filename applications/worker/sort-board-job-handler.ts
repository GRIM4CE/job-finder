import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import {
  addBoardPosting,
  type BoardPosting,
  isKnownBoardJob,
} from "@job-finder/database/add-board-posting";
import {
  type BoardJobRow,
  findBoardJob,
  settleBoardJob,
} from "@job-finder/database/board-job-queries";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import { findLatestProfileVersion } from "@job-finder/database/profile-version-queries";
import type { HimalayasClient } from "@job-finder/himalayas-client/himalayas-client";
import { ownerHomeOf } from "@job-finder/portfolio-client/owner-home";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import {
  isSortedIn,
  type PostingSort,
  sortPosting,
} from "@job-finder/posting-sorting/sort-posting";
import { isObject } from "@job-finder/utilities/type-checks";

type SortBoardJobDependencies = {
  readonly himalayasClient: HimalayasClient;
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

// Undefined for a job that no longer waits.
function findWaitingJob(
  database: Database,
  payload: unknown,
): BoardJobRow | undefined {
  const boardJobId = isObject(payload) ? payload.boardJobId : undefined;
  if (typeof boardJobId !== "number") {
    throw new Error("The sort_board_job payload has no boardJobId.");
  }
  const job = findBoardJob(database, boardJobId);
  return job?.state === "waiting" ? job : undefined;
}

function salaryOf(job: BoardJobRow): BoardPosting["salary"] {
  if (
    job.salary_minimum_cents === null ||
    job.salary_maximum_cents === null ||
    job.salary_period === null ||
    job.salary_currency === null
  ) {
    return undefined;
  }
  return {
    minimumCents: job.salary_minimum_cents,
    maximumCents: job.salary_maximum_cents,
    period: job.salary_period,
    currency: job.salary_currency,
  };
}

// Undefined for a job that lacks what a posting needs.
function boardPostingOf(job: BoardJobRow) {
  const { title, company, description } = job;
  if (title === null || company === null || description === null) {
    return undefined;
  }
  return {
    board: job.board,
    url: job.url,
    title,
    company,
    locationText: job.location_text ?? undefined,
    salary: salaryOf(job),
    description,
    postedAt: job.posted_at ?? undefined,
  };
}

function addJob(
  database: Database,
  now: Date,
  boardJobId: number,
  posting: BoardPosting,
  sort?: PostingSort,
): void {
  runInTransaction(database, () => {
    addBoardPosting(database, posting, now);
    settleBoardJob(database, boardJobId, "added", sort);
  });
}

// Undefined with no picks or no copy of the resume bank to sort by.
function findPerson(database: Database) {
  const profile = findLatestProfileVersion(database);
  const bank = readNewestBank(database);
  if (
    profile === undefined ||
    picksOf(profile) === undefined ||
    bank === undefined
  ) {
    return undefined;
  }
  return { profile, home: ownerHomeOf(bank), bank };
}

// Over the budget the job is added unsorted, so that it is not held back.
async function sortAndSettle(
  database: Database,
  now: Date,
  boardJobId: number,
  context: SortBoardJobDependencies & {
    readonly posting: BoardPosting & { readonly description: string };
    readonly person: NonNullable<ReturnType<typeof findPerson>>;
  },
): Promise<void> {
  const { posting, person, createClaudeClient, dailyCapDollars } = context;
  if (
    isCallOverBudget(database, now, {
      isBudgetIgnored: false,
      dailyCapDollars,
    })
  ) {
    addJob(database, now, boardJobId, posting);
    return;
  }
  const sort = await sortPosting(
    createClaudeClient({ database, now, postingId: undefined }),
    { job: posting, ...person },
  );
  if (isSortedIn(sort)) {
    addJob(database, now, boardJobId, posting, sort);
    return;
  }
  settleBoardJob(database, boardJobId, "left_out", sort);
}

// The one look at a job from a board: it is left out when the app has it, its
// page is gone or the sort says no, and added when not. With nobody to sort it
// by, it stays waiting.
export function createSortBoardJob(dependencies: SortBoardJobDependencies) {
  return async function sortBoardJobTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const job = findWaitingJob(database, payload);
    if (job === undefined) {
      return;
    }
    const posting = boardPostingOf(job);
    if (posting === undefined) {
      throw new Error("The board job has no title, company or description.");
    }
    if (isKnownBoardJob(database, posting, now)) {
      settleBoardJob(database, job.id, "left_out");
      return;
    }
    const person = findPerson(database);
    if (person === undefined) {
      return;
    }
    if (await dependencies.himalayasClient.isJobClosed(job.board_key)) {
      settleBoardJob(database, job.id, "left_out");
      return;
    }
    await sortAndSettle(database, now, job.id, {
      ...dependencies,
      posting,
      person,
    });
  };
}

// After the last try the job is not held back: it is added unsorted, unless the
// app has it by now. It asks nothing of a board or a model.
export function failSortBoardJob(
  database: Database,
  now: Date,
  payload: unknown,
): void {
  const job = findWaitingJob(database, payload);
  if (job === undefined) {
    return;
  }
  const posting = boardPostingOf(job);
  if (posting === undefined) {
    settleBoardJob(database, job.id, "failed");
  } else if (isKnownBoardJob(database, posting, now)) {
    settleBoardJob(database, job.id, "left_out");
  } else {
    addJob(database, now, job.id, posting);
  }
}
