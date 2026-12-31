// The task that sorts the counted jobs under the profile's filters (record
// 0180). Apart from the queries, so that what queues it can import it.
import type { Database } from "../database-connection.ts";
import { hasOpenTask, queueOneTask } from "../mail/task-queries.ts";

export const SORT_BY_PROFILE_FILTERS_TASK_KIND = "sort_by_profile_filters";

// A queued one stands for a new one, as queueOneTask says.
export function queueProfileFilterTask(
  database: Database,
  now: Date,
  options: { readonly isBudgetIgnored: boolean },
): void {
  queueOneTask(database, SORT_BY_PROFILE_FILTERS_TASK_KIND, now, options);
}

// Queued or running.
export function hasOpenProfileFilterTask(database: Database): boolean {
  return hasOpenTask(database, SORT_BY_PROFILE_FILTERS_TASK_KIND);
}
