"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { dismissForGood } from "@job-finder/database/dismissal-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// It shows no notice and has no Undo, as Dismiss.
export async function neverShowJob(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (postingId !== undefined) {
    dismissForGood(
      getSharedDatabase(process.env),
      postingId,
      new Date().toISOString(),
    );
  }
  refreshJobsPages();
}
