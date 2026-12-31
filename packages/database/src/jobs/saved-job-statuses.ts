// This file imports nothing, so client code can import it without pulling in
// the database driver.

export type InProgressStatus =
  "saved" | "reviewing" | "applied" | "interviewing" | "offer";

export type EndStatus = "accepted" | "rejected" | "no_response" | "withdrawn";

// No view lists or counts a dismissed job (record 0072).
export type DismissedStatus = "dismissed";

export const DISMISSED_STATUS: DismissedStatus = "dismissed";

export const IN_PROGRESS_STATUSES: readonly InProgressStatus[] = [
  "saved",
  "reviewing",
  "applied",
  "interviewing",
  "offer",
];

// Dismissed is left out: the Closed view does not list it.
export const END_STATUSES: readonly EndStatus[] = [
  "accepted",
  "rejected",
  "no_response",
  "withdrawn",
];

// Applied and every status after it: a job with one is "applied to" (record
// 0149).
export const APPLIED_TO_STATUSES: readonly (InProgressStatus | EndStatus)[] = [
  "applied",
  "interviewing",
  "offer",
  "accepted",
  "rejected",
  "no_response",
  "withdrawn",
];

export function isAppliedTo(status: string | null): boolean {
  return APPLIED_TO_STATUSES.some((appliedTo) => appliedTo === status);
}

// An application that ended without an offer, so the job can be posted again
// (record 0094). Accepted is not one.
export const ENDED_APPLICATION_STATUSES: readonly EndStatus[] = [
  "rejected",
  "no_response",
  "withdrawn",
];

export const ENDED_APPLICATION_STATUSES_SQL = ENDED_APPLICATION_STATUSES.map(
  (status) => `'${status}'`,
).join(", ");

export function readSavedJobStatus(
  value: string,
): InProgressStatus | EndStatus | DismissedStatus | undefined {
  const statuses = [...IN_PROGRESS_STATUSES, ...END_STATUSES, DISMISSED_STATUS];
  return statuses.find((status) => status === value);
}
