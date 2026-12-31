"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { revokeSession } from "@job-finder/database/session-queries";
import { redirect } from "next/navigation";
import {
  clearSessionCookie,
  requireSignedInAction,
} from "../../../request/signed-in-session";
import { SIGNED_OUT_ADDRESS } from "../entry-screens/signed-out-address";

export async function signOut(): Promise<void> {
  const session = await requireSignedInAction();
  if (session === undefined) {
    return;
  }
  revokeSession(
    getSharedDatabase(process.env),
    session.id,
    new Date().toISOString(),
  );
  await clearSessionCookie();
  redirect(SIGNED_OUT_ADDRESS);
}
