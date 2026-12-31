"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { queueRatingTask } from "@job-finder/database/skill-rating-queries";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function retryRatings(): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  queueRatingTask(getSharedDatabase(process.env), new Date(), {
    isBudgetIgnored: true,
  });
  revalidatePath("/profile/improve-your-resume");
}
