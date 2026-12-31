import type { Database } from "@job-finder/database/database-connection";
import {
  claimDueTask,
  completeTask,
  type TaskRow,
} from "@job-finder/database/task-queries";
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
