"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { dismissRole } from "@job-finder/database/suggested-role-queries";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function dismissSuggestedRole(name: string): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const trimmed = String(name).trim();
  if (trimmed === "") {
    return;
  }
  dismissRole(getSharedDatabase(process.env), trimmed, new Date());
  revalidatePath("/profile");
  revalidatePath("/settings");
}
