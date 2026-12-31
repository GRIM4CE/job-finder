"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { queueDeepReadOnRequest } from "@job-finder/database/deep-read-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

export async function retryPostingRead(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (postingId !== undefined) {
    queueDeepReadOnRequest(
      getSharedDatabase(process.env),
      postingId,
      new Date(),
    );
  }
  refreshJobsPages();
}
