"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// Dismissing shows no notice and has no Undo (record 0072).
export async function dismissJob(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (postingId !== undefined) {
    insertDismissedJob(
      getSharedDatabase(process.env),
      postingId,
      new Date().toISOString(),
    );
  }
  refreshJobsPages();
}
