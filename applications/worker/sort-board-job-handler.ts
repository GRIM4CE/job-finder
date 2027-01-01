import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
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
  storeFullJob,
} from "@job-finder/database/board-job-queries";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import type { HimalayasClient } from "@job-finder/himalayas-client/himalayas-client";
import { ownerHomeOf } from "@job-finder/portfolio-client/owner-home";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import {
  isSortedIn,
  type PostingSort,
  sortPosting,
} from "@job-finder/posting-sorting/sort-posting";
import {
  type PostingSplit,
  type SplitRole,
  splitPosting,
} from "@job-finder/posting-sorting/split-posting";
import { isTitleWanted } from "@job-finder/posting-sorting/title-rules";
import { isObject } from "@job-finder/utilities/type-checks";
import { isPaidTooLittle } from "./board-rules.ts";

type SortBoardJobDependencies = {
  readonly himalayasClient: HimalayasClient;
  readonly companyBoardClient: CompanyBoardClient;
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

function requirePostingOf(job: BoardJobRow) {
  const posting = boardPostingOf(job);
  if (posting === undefined) {
    throw new Error("The board job has no title, company or description.");
  }
  return posting;
}

async function sortHimalayasJob(
  database: Database,
  now: Date,
  job: BoardJobRow,
  dependencies: SortBoardJobDependencies,
): Promise<void> {
  const posting = requirePostingOf(job);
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
}

// The job with what its company's board says of it, which is stored as soon as
// it is read, so the board is asked once. Undefined for a job it no longer has.
async function readFullJob(
  database: Database,
  job: BoardJobRow,
  client: CompanyBoardClient,
): Promise<BoardJobRow | undefined> {
  if (job.description !== null) {
    return job;
  }
  const { url, title, company } = job;
  if (title === null || company === null) {
    throw new Error("The board job has no title or company.");
  }
  const locationText = job.location_text ?? undefined;
  const full = await client.readJob({ url, title, company, locationText });
  if (full === "gone") {
    return undefined;
  }
  storeFullJob(database, job.id, full);
  return findBoardJob(database, job.id);
}

// The title and pay rules run here, on what the company's own board says.
async function sortCompanyBoardJob(
  database: Database,
  now: Date,
  job: BoardJobRow,
  dependencies: SortBoardJobDependencies,
): Promise<void> {
  const person = findPerson(database);
  if (person === undefined) {
    return;
  }
  const full = await readFullJob(
    database,
    job,
    dependencies.companyBoardClient,
  );
  const posting = full === undefined ? undefined : requirePostingOf(full);
  if (
    posting === undefined ||
    !isTitleWanted(posting.title) ||
    isPaidTooLittle(posting, person.profile) ||
    isKnownBoardJob(database, posting, now)
  ) {
    settleBoardJob(database, job.id, "left_out");
    return;
  }
  await sortAndSettle(database, now, job.id, {
    ...dependencies,
    posting,
    person,
  });
}

function rolePostingOf(
  job: BoardJobRow & { readonly description: string },
  company: string,
  role: SplitRole,
): BoardPosting {
  return {
    board: job.board,
    url: job.url,
    title: role.title,
    company,
    locationText: role.location === "" ? undefined : role.location,
    salary: role.salary,
    description: job.description,
    postedAt: job.posted_at ?? undefined,
  };
}

// The roles go in with the post's state in one transaction, so that a task run
// twice adds none twice. Each is asked about once those before it are in, so of
// two with the same title only the first is added.
function addRoles(
  database: Database,
  now: Date,
  job: BoardJobRow & { readonly description: string },
  split: PostingSplit,
  profile: ProfileVersionRow,
): void {
  const postings = (split.company === "" ? [] : split.roles)
    .filter((role) => isSortedIn(role) && isTitleWanted(role.title))
    .map((role) => rolePostingOf(job, split.company, role))
    .filter((posting) => !isPaidTooLittle(posting, profile));
  runInTransaction(database, () => {
    let isAnyAdded = false;
    for (const posting of postings) {
      if (!isKnownBoardJob(database, posting, now)) {
        addBoardPosting(database, posting, now);
        isAnyAdded = true;
      }
    }
    const state = isAnyAdded ? "added" : "left_out";
    settleBoardJob(database, job.id, state, split);
  });
}

// Only a model knows a post's roles, so over the budget the post stays waiting,
// for the next check to queue again.
async function sortHackerNewsPost(
  database: Database,
  now: Date,
  job: BoardJobRow,
  { createClaudeClient, dailyCapDollars }: SortBoardJobDependencies,
): Promise<void> {
  const { description } = job;
  if (description === null) {
    throw new Error("The board job has no description.");
  }
  const person = findPerson(database);
  const budget = { isBudgetIgnored: false, dailyCapDollars };
  if (person === undefined || isCallOverBudget(database, now, budget)) {
    return;
  }
  const split = await splitPosting(
    createClaudeClient({ database, now, postingId: undefined }),
    { description, ...person },
  );
  addRoles(database, now, { ...job, description }, split, person.profile);
}

const SORTS = {
  himalayas: sortHimalayasJob,
  hacker_news: sortHackerNewsPost,
  company_board: sortCompanyBoardJob,
};

// The one look at what a board listed. A job is left out when the app has it,
// it is gone or the sort says no, and added when not. A Hacker News post adds
// each of its roles that passes. With nobody to sort by, any of them waits.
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
    await SORTS[job.board](database, now, job, dependencies);
  };
}

// After the last try a job is not held back: it is added unsorted, unless the
// app has it by now. A Hacker News post, whose roles no model has read, is
// failed. Nothing is asked of a board or a model.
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
