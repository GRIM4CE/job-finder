"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findReplaceableJob } from "@job-finder/database/job-details-queries";
import { savePosting } from "@job-finder/database/save-posting";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { redirect, RedirectType } from "next/navigation";
import { readFormText } from "../../../request/read-form-text";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { jobAddressFromForm, listAddressFromForm } from "../views/page-number";
import { JOB_TABS, readJobTab } from "./job-tabs";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// A job saved, dismissed or filtered since the page opened has no decision
// left: the press changes nothing and shows the job as it now is.
function canDecide(postingId: number | undefined): postingId is number {
  return (
    postingId !== undefined &&
    findReplaceableJob(getSharedDatabase(process.env), postingId) !== undefined
  );
}

// Dismiss ends on the list and the page that the link back names. The page may
// be past the last one by now: the list shows its last page then.
export async function dismissFromPage(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (canDecide(postingId)) {
    insertDismissedJob(
      getSharedDatabase(process.env),
      postingId,
      new Date().toISOString(),
    );
  }
  refreshJobsPages();
  redirect(listAddressFromForm(formData));
}

// Save stays on the job's page and its tab, with the list it was opened from.
// It adds no step to the history, so one Back still shows that list.
export async function saveFromPage(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (canDecide(postingId)) {
    savePosting(getSharedDatabase(process.env), postingId, new Date());
  }
  refreshJobsPages();
  redirect(
    postingId === undefined
      ? "/"
      : jobAddressFromForm(
          postingId,
          formData,
          readJobTab(readFormText(formData.get("tab")), JOB_TABS),
        ),
    RedirectType.replace,
  );
}
