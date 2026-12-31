"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { restoreReviewArchive } from "@job-finder/database/review-archive-queries";
import { revalidatePath } from "next/cache";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function restoreArchive(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const archiveId = readRecordId(formData.get("archiveId"));
  if (archiveId !== undefined) {
    restoreReviewArchive(getSharedDatabase(process.env), archiveId);
  }
  revalidatePath("/analytics/app-quality");
}
