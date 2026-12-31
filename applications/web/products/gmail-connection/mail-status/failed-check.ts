import type { Database } from "@job-finder/database/database-connection";
import type { MailAccountRow } from "@job-finder/database/mail-account-queries";
import { findLatestFinishedTask } from "@job-finder/database/task-queries";
import { POLL_MAIL_TASK_KIND } from "@job-finder/gmail-client/gmail-client";
import { isLatestCheckFailureShown } from "../gmail-settings/mail-words";

const NO_REASON_TEXT = "Not recorded";

export type FailedCheck = {
  readonly finishedAt: string;
  readonly reason: string;
};

export function failedCheckOf(
  database: Database,
  account: MailAccountRow | undefined,
): FailedCheck | undefined {
  const task = findLatestFinishedTask(database, POLL_MAIL_TASK_KIND);
  if (
    task === undefined ||
    task.finished_at === null ||
    !isLatestCheckFailureShown(task, account?.last_polled_at ?? null)
  ) {
    return undefined;
  }
  return {
    finishedAt: task.finished_at,
    reason: task.last_error ?? NO_REASON_TEXT,
  };
}
