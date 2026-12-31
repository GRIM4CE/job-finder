import type { Database } from "@job-finder/database/database-connection";
import {
  claimDueTask,
  failTask,
  type FailedForGood,
} from "@job-finder/database/task-queries";
import { minutesAfter } from "@job-finder/utilities/moments";
import { FAILED_CHECK_ATTEMPTS } from "./database-state.ts";

// Fails the due task of a kind as the worker does for good: each try a minute
// after the one before, and the last one runs onFailedForGood.
export function failTaskForGood(
  database: Database,
  kind: string,
  errorText: string,
  firstAttemptAt: Date,
  onFailedForGood?: FailedForGood,
): void {
  for (let attempt = 0; attempt < FAILED_CHECK_ATTEMPTS; attempt += 1) {
    const attemptAt = minutesAfter(firstAttemptAt, attempt);
    const task = claimDueTask(database, attemptAt, [kind]);
    if (task === undefined) {
      throw new Error(`No ${kind} task was due.`);
    }
    failTask(database, task, errorText, attemptAt, onFailedForGood);
  }
}
