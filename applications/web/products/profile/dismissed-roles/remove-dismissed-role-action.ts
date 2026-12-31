"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { removeDismissedRole } from "@job-finder/database/suggested-role-queries";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function removeRole(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const id = Number(readFormText(formData.get("id")));
  removeDismissedRole(getSharedDatabase(process.env), id);
  revalidatePath("/settings");
  revalidatePath("/profile");
}
