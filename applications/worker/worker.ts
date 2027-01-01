import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import {
  MIGRATIONS_FOLDER,
  migrateDatabase,
} from "@job-finder/database/migration-runner";
import { chooseGmailClient } from "@job-finder/gmail-client/choose-gmail-client";
import { chooseCompanyBoardClient } from "@job-finder/company-board-client/choose-company-board-client";
import {
  CHECK_COMPANY_BOARDS_TASK_KIND,
  type CompanyBoardClient,
} from "@job-finder/company-board-client/company-board-client";
import { SORT_BOARD_JOB_TASK_KIND } from "@job-finder/database/board-job-queries";
import { FIND_ON_COMPANY_BOARDS_TASK_KIND } from "@job-finder/database/board-lookup-queries";
import { chooseHimalayasClient } from "@job-finder/himalayas-client/choose-himalayas-client";
import { CHECK_HIMALAYAS_TASK_KIND } from "@job-finder/himalayas-client/himalayas-client";
import { chooseHackerNewsClient } from "@job-finder/hacker-news-client/choose-hacker-news-client";
import { CHECK_HACKER_NEWS_TASK_KIND } from "@job-finder/hacker-news-client/hacker-news-client";
import { POLL_MAIL_TASK_KIND } from "@job-finder/gmail-client/gmail-client";
import {
  FILTER_POSTING_TASK_KIND,
  READ_LISTING_TASK_KIND,
} from "@job-finder/database/listing-queries";
import { READ_OWNER_LISTING_TASK_KIND } from "@job-finder/database/owner-listing-queries";
import {
  queueMissingPostedTimes,
  READ_POSTED_TIME_TASK_KIND,
} from "@job-finder/database/posted-time-queries";
import { CLOSE_SILENT_APPLICATIONS_TASK_KIND } from "@job-finder/database/silent-applications";
import { queueStuckPostings } from "@job-finder/database/stuck-posting-queries";
import { SUGGEST_SKILL_NAMES_TASK_KIND } from "@job-finder/database/suggested-skill-name-queries";
import { chooseListingClient } from "@job-finder/job-posting-client/choose-listing-client";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { chooseClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { SCORE_POSTING_TASK_KIND } from "@job-finder/database/score-queries";
import {
  DEEP_READ_POSTING_TASK_KIND,
  READ_SAVED_POSTING_TASK_KIND,
} from "@job-finder/database/posting-read-columns";
import { BUILD_RESUME_TASK_KIND } from "@job-finder/database/resume-queries";
import { RATE_BULLETS_TASK_KIND } from "@job-finder/database/skill-rating-queries";
import { SUGGEST_ROLES_TASK_KIND } from "@job-finder/database/suggested-role-queries";
import { SORT_BY_PROFILE_FILTERS_TASK_KIND } from "@job-finder/database/profile-filter-task";
import { REVIEW_RESUME_TASK_KIND } from "@job-finder/database/review-finding-queries";
import { chooseTypeSafeClient } from "@job-finder/typesafe-client/typesafe-client";
import { errorMessage } from "@job-finder/utilities/error-message";
import { createBuildResume, failBuildResume } from "./build-resume-handler.ts";
import { createCheckCompanyBoards } from "./check-company-boards-handler.ts";
import { createCheckHackerNews } from "./check-hacker-news-handler.ts";
import { createCheckHimalayas } from "./check-himalayas-handler.ts";
import { closeSilentApplicationsTask } from "./close-silent-applications-handler.ts";
import {
  createDeepReadPosting,
  failDeepReadPosting,
} from "./deep-read-posting-handler.ts";
import {
  createFilterPosting,
  failFilterPosting,
} from "./filter-posting-handler.ts";
import {
  createFindOnCompanyBoards,
  failFindOnCompanyBoards,
} from "./find-on-company-boards-handler.ts";
import { createPollMail } from "./poll-mail-handler.ts";
import {
  createRateBullets,
  queueMissingRatings,
} from "./rate-bullets-handler.ts";
import { createReadListing, failReadListing } from "./read-listing-handler.ts";
import {
  createReadOwnerListing,
  failReadOwnerListing,
} from "./read-owner-listing-handler.ts";
import { createReadPostedTime } from "./read-posted-time-handler.ts";
import {
  createReadSavedPosting,
  failReadSavedPosting,
} from "./read-saved-posting-handler.ts";
import {
  createReviewResume,
  failReviewResume,
} from "./review-resume-handler.ts";
import { createScorePosting } from "./score-posting-handler.ts";
import {
  createSortBoardJob,
  failSortBoardJob,
} from "./sort-board-job-handler.ts";
import {
  createSortByProfileFilters,
  queueMissingFilterSorting,
} from "./sort-by-profile-filters-handler.ts";
import { createSuggestRoles } from "./suggest-roles-handler.ts";
import { createSuggestSkillNames } from "./suggest-skill-names-handler.ts";
import { type FailureSteps, runTick, type TaskHandlers } from "./tick.ts";
import { createSiteGap, type SiteGap } from "./site-gap.ts";
import { createWorkerLoop, type TickResult } from "./worker-loop.ts";
import { validateWorkerSettings } from "./worker-settings.ts";

const FAILURE_STATUS = 1;
// A crash must never hide a job from New, or leave a link read for good.
const FAILURE_STEPS: FailureSteps = {
  [READ_OWNER_LISTING_TASK_KIND]: failReadOwnerListing,
  [FIND_ON_COMPANY_BOARDS_TASK_KIND]: failFindOnCompanyBoards,
  [READ_LISTING_TASK_KIND]: failReadListing,
  [READ_SAVED_POSTING_TASK_KIND]: failReadSavedPosting,
  [BUILD_RESUME_TASK_KIND]: failBuildResume,
  [REVIEW_RESUME_TASK_KIND]: failReviewResume,
  [FILTER_POSTING_TASK_KIND]: failFilterPosting,
  [DEEP_READ_POSTING_TASK_KIND]: failDeepReadPosting,
  [SORT_BOARD_JOB_TASK_KIND]: failSortBoardJob,
};
const USAGE =
  "Start it with one argument: run (keep going), once (one tick) or until-idle (ticks until no task is due).";

function reportStuckPostings(database: Database): void {
  const queuedCount = queueStuckPostings(database, new Date());
  if (queuedCount > 0) {
    const noun = queuedCount === 1 ? "job" : "jobs";
    console.log(
      `Job Finder worker queued ${String(queuedCount)} stuck ${noun} again.`,
    );
  }
}

// A page is read once, so one read before the posted time was kept would show
// "Seen" for good.
function reportMissingPostedTimes(database: Database): void {
  const queuedCount = queueMissingPostedTimes(database, new Date());
  if (queuedCount > 0) {
    const noun = queuedCount === 1 ? "job" : "jobs";
    console.log(
      `Job Finder worker will look for the posted time of ${String(queuedCount)} ${noun}.`,
    );
  }
}

function reportMissingRatings(database: Database): void {
  if (queueMissingRatings(database, new Date())) {
    console.log("Job Finder worker will rate the resume bank's bullets.");
  }
}

function reportFilterSorting(database: Database): void {
  if (queueMissingFilterSorting(database, new Date())) {
    console.log(
      "Job Finder worker will sort jobs under the profile's filters.",
    );
  }
}

// What the tasks of a posting ask the models with.
function modelsOf({
  anthropic,
  typesafe,
}: ReturnType<typeof validateWorkerSettings>) {
  return {
    createClaudeClient: chooseClaudeClient(anthropic),
    createTypeSafeClient: chooseTypeSafeClient(typesafe),
    dailyCapDollars: anthropic.dailyCapDollars,
  };
}

// The tasks that read an alert's job from its company's board or its own page.
function readHandlersOf(
  { anthropic }: ReturnType<typeof validateWorkerSettings>,
  siteGap: SiteGap,
  companyBoardClient: CompanyBoardClient,
): TaskHandlers {
  return {
    [FIND_ON_COMPANY_BOARDS_TASK_KIND]: createFindOnCompanyBoards({
      companyBoardClient,
    }),
    [READ_LISTING_TASK_KIND]: createReadListing({
      client: chooseListingClient(process.env),
      createClaudeClient: chooseClaudeClient(anthropic),
      dailyCapDollars: anthropic.dailyCapDollars,
      siteGap,
    }),
    [READ_POSTED_TIME_TASK_KIND]: createReadPostedTime({
      client: chooseListingClient(process.env),
      siteGap,
    }),
  };
}

// Jobs from a board, which wait behind every job from an alert.
function boardHandlersOf(
  models: ReturnType<typeof modelsOf>,
  companyBoardClient: CompanyBoardClient,
): TaskHandlers {
  const himalayasClient = chooseHimalayasClient(process.env);
  return {
    [CHECK_HIMALAYAS_TASK_KIND]: createCheckHimalayas({ himalayasClient }),
    [CHECK_HACKER_NEWS_TASK_KIND]: createCheckHackerNews({
      hackerNewsClient: chooseHackerNewsClient(process.env),
    }),
    [SORT_BOARD_JOB_TASK_KIND]: createSortBoardJob({
      himalayasClient,
      companyBoardClient,
      ...models,
    }),
  };
}

// The tasks that wait behind the rest.
function lastHandlersOf(
  models: ReturnType<typeof modelsOf>,
  companyBoardClient: CompanyBoardClient,
): TaskHandlers {
  return {
    [CLOSE_SILENT_APPLICATIONS_TASK_KIND]: closeSilentApplicationsTask,
    [SUGGEST_SKILL_NAMES_TASK_KIND]: createSuggestSkillNames(models),
    [CHECK_COMPANY_BOARDS_TASK_KIND]: createCheckCompanyBoards({
      companyBoardClient,
    }),
  };
}

// The order is the order in which due tasks of each kind are taken.
function handlersOf(
  settings: ReturnType<typeof validateWorkerSettings>,
  siteGap: SiteGap,
): TaskHandlers {
  const models = modelsOf(settings);
  const companyBoardClient = chooseCompanyBoardClient(process.env);
  return {
    [POLL_MAIL_TASK_KIND]: createPollMail({
      client: chooseGmailClient(process.env).client,
      tokenKey: settings.gmail.tokenKey,
    }),
    // Second, because the owner is waiting on the page.
    [READ_OWNER_LISTING_TASK_KIND]: createReadOwnerListing({
      client: chooseListingClient(process.env),
      createClaudeClient: chooseClaudeClient(settings.anthropic),
      companyBoardClient,
      siteGap,
    }),
    // Ahead of the filter, because the owner is waiting on it too.
    [READ_SAVED_POSTING_TASK_KIND]: createReadSavedPosting(models),
    [BUILD_RESUME_TASK_KIND]: createBuildResume({ ...models, makeResumePdf }),
    [REVIEW_RESUME_TASK_KIND]: createReviewResume(models),
    [FILTER_POSTING_TASK_KIND]: createFilterPosting(models),
    [DEEP_READ_POSTING_TASK_KIND]: createDeepReadPosting(models),
    [SCORE_POSTING_TASK_KIND]: createScorePosting(models),
    [SUGGEST_ROLES_TASK_KIND]: createSuggestRoles(models),
    [RATE_BULLETS_TASK_KIND]: createRateBullets(models),
    [SORT_BY_PROFILE_FILTERS_TASK_KIND]: createSortByProfileFilters(models),
    ...readHandlersOf(settings, siteGap, companyBoardClient),
    ...boardHandlersOf(models, companyBoardClient),
    ...lastHandlersOf(models, companyBoardClient),
  };
}

function startWorker(): {
  database: Database;
  handlers: TaskHandlers;
  siteGap: SiteGap;
} {
  const settings = validateWorkerSettings(process.env);
  const database = openDatabase(settings.database.databasePath);
  migrateDatabase(database, MIGRATIONS_FOLDER);
  const siteGap = createSiteGap();
  const handlers = handlersOf(settings, siteGap);
  console.log("Job Finder worker started.");
  reportStuckPostings(database);
  reportMissingPostedTimes(database);
  reportMissingRatings(database);
  reportFilterSorting(database);
  return { database, handlers, siteGap };
}

// A handler that threw is not a success: its error is on the task, and a script
// that runs `once` must be able to see it. A message never holds a token or a
// key.
async function tick(
  database: Database,
  handlers: TaskHandlers,
  siteGap: SiteGap | undefined,
): Promise<TickResult> {
  try {
    const outcome = await runTick(
      database,
      new Date(),
      handlers,
      FAILURE_STEPS,
      siteGap,
    );
    if (outcome === "failed") {
      console.error(
        "Job Finder worker task failed. Its error is on the task and it will be tried again.",
      );
    }
    return outcome;
  } catch (error) {
    console.error(`Job Finder worker tick failed. ${errorMessage(error)}`);
    return "threw";
  }
}

async function runUntilEnded(
  database: Database,
  handlers: TaskHandlers,
  siteGap: SiteGap,
): Promise<void> {
  const loop = createWorkerLoop(() => tick(database, handlers, siteGap));
  const end = () => {
    loop.end();
  };
  process.on("SIGTERM", end);
  process.on("SIGINT", end);
  await loop.run();
}

// For tests only. With no site gap, two reads of one site run back to back, so
// it must never be used against real sites.
async function runUntilIdle(
  database: Database,
  handlers: TaskHandlers,
): Promise<number> {
  let hasFailedTask = false;
  for (;;) {
    const result = await tick(database, handlers, undefined);
    if (result === "threw") {
      return FAILURE_STATUS;
    }
    if (result === "idle") {
      return hasFailedTask ? FAILURE_STATUS : 0;
    }
    hasFailedTask ||= result === "failed";
  }
}

async function main(argument: string | undefined): Promise<number> {
  if (argument !== "run" && argument !== "once" && argument !== "until-idle") {
    throw new Error(USAGE);
  }
  const { database, handlers, siteGap } = startWorker();
  try {
    if (argument === "until-idle") {
      return await runUntilIdle(database, handlers);
    }
    if (argument === "once") {
      const result = await tick(database, handlers, siteGap);
      return result === "failed" || result === "threw" ? FAILURE_STATUS : 0;
    }
    await runUntilEnded(database, handlers, siteGap);
    return 0;
  } finally {
    database.close();
  }
}

try {
  process.exitCode = await main(process.argv[2]);
} catch (error) {
  console.error(`Job Finder worker cannot start. ${errorMessage(error)}`);
  process.exitCode = FAILURE_STATUS;
}
