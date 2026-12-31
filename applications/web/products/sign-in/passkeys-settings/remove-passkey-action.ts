"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  countPasskeys,
  deletePasskey,
} from "@job-finder/database/passkey-queries";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readRecordId } from "../../../request/read-record-id";
import {
  clearSessionCookie,
  requireSignedInAction,
} from "../../../request/signed-in-session";

export async function removePasskey(formData: FormData): Promise<void> {
  const session = await requireSignedInAction();
  const passkeyId = readRecordId(formData.get("passkeyId"));
  if (session === undefined || passkeyId === undefined) {
    return;
  }
  const database = getSharedDatabase(process.env);
  deletePasskey(database, passkeyId);
  if (passkeyId !== session.passkey_id) {
    revalidatePath("/settings");
    return;
  }
  await clearSessionCookie();
  redirect(countPasskeys(database) > 0 ? "/signin" : "/setup");
}
