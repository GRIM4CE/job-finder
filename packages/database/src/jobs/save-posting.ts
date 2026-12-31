import { type Database, runInTransaction } from "../database-connection.ts";
import { queueTask } from "../mail/task-queries.ts";
import { queueProfileFilterTask } from "../profile/profile-filter-task.ts";
import { startResume } from "../resumes/resume-queries.ts";
import { READ_SAVED_POSTING_TASK_KIND } from "./posting-read-columns.ts";
import { insertSavedJob, type SavedJobRow } from "./saved-job-queries.ts";

// The job, with a resume being built or else the task that reads its posting
// again (record 0136), and the sorting under the profile's filters, all or
// nothing. Undefined, with nothing queued, for one already saved or dismissed.
export function savePosting(
  database: Database,
  postingId: number,
  now: Date,
): SavedJobRow | undefined {
  return runInTransaction(database, () => {
    const savedJob = insertSavedJob(database, postingId, now.toISOString());
    if (savedJob === undefined) {
      return undefined;
    }
    const isBuilding = startResume(database, {
      savedJobId: savedJob.id,
      now,
      isBudgetIgnored: false,
    });
    if (!isBuilding) {
      queueTask(
        database,
        READ_SAVED_POSTING_TASK_KIND,
        { postingId },
        now,
        now,
      );
    }
    queueProfileFilterTask(database, now, { isBudgetIgnored: false });
    return savedJob;
  });
}
