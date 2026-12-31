import type { TaskRow } from "@job-finder/database/task-queries";

function newEmailsText(count: number): string {
  return count === 1 ? "1 new email" : `${String(count)} new emails`;
}

// The count is null before the first check, and after one that ran before
// counts were kept.
export function lastCheckText(
  elapsedText: string,
  newMessageCount: number | null,
): string {
  return newMessageCount === null || newMessageCount < 1
    ? elapsedText
    : `${elapsedText}, ${newEmailsText(newMessageCount)}`;
}

// While a failed check is shown, the row is about the last one that worked.
export function lastCheckName(isFailureShown: boolean): string {
  return isFailureShown ? "Last check that worked" : "Last check";
}

export function noCheckText(isFailureShown: boolean): string {
  return isFailureShown ? "None yet" : "Not yet";
}

export function notReadText(count: number): string {
  return count === 1 ? "1 alert" : `${String(count)} alerts`;
}

// A failure counts only when no check has worked since.
export function isLatestCheckFailureShown(
  latestFinishedTask: Pick<TaskRow, "status" | "finished_at"> | undefined,
  lastPolledAt: string | null,
): boolean {
  if (
    latestFinishedTask?.status !== "failed" ||
    latestFinishedTask.finished_at === null
  ) {
    return false;
  }
  return (
    lastPolledAt === null ||
    Date.parse(latestFinishedTask.finished_at) > Date.parse(lastPolledAt)
  );
}
