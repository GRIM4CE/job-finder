"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { savePosting } from "@job-finder/database/save-posting";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// Saving shows no notice and has no Undo (record 0072).
export async function saveJob(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (postingId !== undefined) {
    savePosting(getSharedDatabase(process.env), postingId, new Date());
  }
  refreshJobsPages();
}
