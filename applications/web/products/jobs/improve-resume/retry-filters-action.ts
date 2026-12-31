"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { queueProfileFilterTask } from "@job-finder/database/profile-filter-task";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function retryFilters(): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  queueProfileFilterTask(getSharedDatabase(process.env), new Date(), {
    isBudgetIgnored: true,
  });
  revalidatePath("/profile/improve-your-resume");
}
