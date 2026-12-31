// The filters of Improve your resume, made as the worker makes them: its task,
// run on the fake client over the jobs the seed saved.
import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import type { Database } from "@job-finder/database/database-connection";
import { SORT_BY_PROFILE_FILTERS_TASK_KIND } from "@job-finder/database/profile-filter-task";
import {
  createSortByProfileFilters,
  queueMissingFilterSorting,
} from "../sort-by-profile-filters-handler.ts";
import { runDueTasks } from "./run-due-tasks.ts";

const DAILY_CAP_DOLLARS = 5;

// Once every job is saved and read.
export async function seedProfileFilters(database: Database): Promise<void> {
  queueMissingFilterSorting(database, new Date());
  await runDueTasks(database, {
    [SORT_BY_PROFILE_FILTERS_TASK_KIND]: createSortByProfileFilters({
      createClaudeClient: createFakeClaudeClient,
      dailyCapDollars: DAILY_CAP_DOLLARS,
    }),
  });
}
