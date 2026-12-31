"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { queueScoreOnRequest } from "@job-finder/database/score-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// The owner asked for this score, so it runs past the monthly allowance (record
// 0082).
export async function scorePostingNow(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (postingId !== undefined) {
    queueScoreOnRequest(getSharedDatabase(process.env), postingId, new Date());
  }
  refreshJobsPages();
}
