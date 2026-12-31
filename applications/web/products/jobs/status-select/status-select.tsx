"use client";

import type { SavedJobStatus } from "@job-finder/database/saved-job-queries";
import {
  DISMISSED_STATUS,
  END_STATUSES,
  IN_PROGRESS_STATUSES,
} from "@job-finder/database/saved-job-statuses";
import { Select } from "@job-finder/design-system/select";
import type { ChangeEvent, ReactNode } from "react";
import { statusName } from "../views/jobs-views";
import { markReturn } from "../views/list-place";

type StatusSelectProps = {
  readonly savedJobId: number;
  readonly postingId: number;
  // Names the control for a screen reader.
  readonly title: string;
  readonly status: SavedJobStatus;
  readonly action: (formData: FormData) => Promise<void>;
  // On the job's page, a pick of Dismissed goes back to the list.
  readonly isOnJobPage?: boolean;
  // Hidden fields the action reads besides the job and its status.
  readonly children?: ReactNode;
};

// One flat list with no group headings (record 0073).
const STATUSES: readonly SavedJobStatus[] = [
  ...IN_PROGRESS_STATUSES,
  ...END_STATUSES,
  DISMISSED_STATUS,
];

function submitPick(
  event: ChangeEvent<HTMLSelectElement>,
  isOnJobPage: boolean,
): void {
  if (isOnJobPage && event.currentTarget.value === DISMISSED_STATUS) {
    markReturn();
  }
  event.currentTarget.form?.requestSubmit();
}

// autoComplete="off" stops the browser from restoring an old pick over the
// job's status.
export function StatusSelect({
  savedJobId,
  postingId,
  title,
  status,
  action,
  isOnJobPage = false,
  children,
}: StatusSelectProps) {
  return (
    <form action={action}>
      <input type="hidden" name="savedJobId" value={savedJobId} />
      <input type="hidden" name="postingId" value={postingId} />
      {children}
      <Select
        key={status}
        label={`Status of ${title}`}
        name="status"
        autoComplete="off"
        defaultValue={status}
        onChange={(event) => {
          submitPick(event, isOnJobPage);
        }}
      >
        {STATUSES.map((option) => (
          <option key={option} value={option}>
            {statusName(option)}
          </option>
        ))}
      </Select>
    </form>
  );
}
