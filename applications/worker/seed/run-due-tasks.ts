import type { Database } from "@job-finder/database/database-connection";
import {
  claimDueTask,
  completeTask,
  type TaskRow,
} from "@job-finder/database/task-queries";
import { readPostingTask } from "../posting-task.ts";
import type { TaskHandlers } from "../tick.ts";

// Runs the due tasks of the handlers' kinds as the worker would, in its order.
export async function runDueTasks(
  database: Database,
  handlers: TaskHandlers,
  isLeftQueued?: (task: TaskRow) => boolean,
): Promise<void> {
  for (;;) {
    const now = new Date();
    const task = claimDueTask(
      database,
      now,
      Object.keys(handlers),
      undefined,
      isLeftQueued,
    );
    if (task === undefined) {
      return;
    }
    await handlers[task.kind](database, now, JSON.parse(task.payload));
    completeTask(database, task, now);
  }
}

// Runs the posting's own tasks, and leaves the other postings' tasks queued.
export function runTasksOfPosting(
  database: Database,
  handlers: TaskHandlers,
  postingId: number,
): Promise<void> {
  return runDueTasks(
    database,
    handlers,
    (task) =>
      readPostingTask(JSON.parse(task.payload), task.kind).postingId !==
      postingId,
  );
}
