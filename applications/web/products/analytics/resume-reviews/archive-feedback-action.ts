"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { archiveResumeFeedback } from "@job-finder/database/review-archive-queries";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function archiveFeedback(): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  archiveResumeFeedback(getSharedDatabase(process.env), new Date());
  revalidatePath("/analytics/app-quality");
}
