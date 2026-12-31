"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  changeSavedJobStatus,
  type SavedJobStatus,
} from "@job-finder/database/saved-job-queries";
import {
  DISMISSED_STATUS,
  readSavedJobStatus,
} from "@job-finder/database/saved-job-statuses";
import { redirect, RedirectType } from "next/navigation";
import { readFormText } from "../../../request/read-form-text";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { JOB_TABS, readJobTab } from "../job-page/job-tabs";
import { jobAddressFromForm, listAddressFromForm } from "../views/page-number";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

type StatusPick = {
  readonly postingId: number | undefined;
  readonly status: SavedJobStatus | undefined;
};

// A move is dated the moment it is picked (record 0072).
function moveJob(formData: FormData): StatusPick {
  const savedJobId = readRecordId(formData.get("savedJobId"));
  const postingId = readRecordId(formData.get("postingId"));
  const status = readSavedJobStatus(readFormText(formData.get("status")));
  const now = new Date().toISOString();
  if (
    savedJobId !== undefined &&
    postingId !== undefined &&
    status !== undefined
  ) {
    changeSavedJobStatus(getSharedDatabase(process.env), {
      savedJobId,
      postingId,
      status,
      at: now,
      recordedAt: now,
    });
  }
  refreshJobsPages();
  return { postingId, status };
}

// The list stays open, so several jobs can be moved one after the other.
export async function changeStatusOnCard(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  moveJob(formData);
}

// A dismissed job has no page, so that pick returns to the list the link back
// names. Any other pick stays on the job's page and its tab, and adds no step
// to the history.
export async function changeStatusOnPage(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const { postingId, status } = moveJob(formData);
  if (postingId === undefined || status === DISMISSED_STATUS) {
    redirect(listAddressFromForm(formData));
  }
  redirect(
    jobAddressFromForm(
      postingId,
      formData,
      readJobTab(readFormText(formData.get("tab")), JOB_TABS),
    ),
    RedirectType.replace,
  );
}
