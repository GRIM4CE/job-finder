"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { retryListingRead as retryRead } from "@job-finder/database/listing-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

export async function retryListingRead(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  if (postingId !== undefined) {
    retryRead(getSharedDatabase(process.env), postingId, new Date());
  }
  refreshJobsPages();
}
