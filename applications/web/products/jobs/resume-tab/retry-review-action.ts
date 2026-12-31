"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { retryReview as queueReviewAgain } from "@job-finder/database/review-finding-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

export async function retryReview(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const resumeId = readRecordId(formData.get("resumeId"));
  if (resumeId !== undefined) {
    queueReviewAgain(getSharedDatabase(process.env), resumeId, new Date());
  }
  refreshJobsPages();
}
