"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { retryRoleSuggestionTask } from "@job-finder/database/suggested-role-queries";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function retrySuggestions(): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  retryRoleSuggestionTask(getSharedDatabase(process.env), new Date());
  revalidatePath("/profile");
}
