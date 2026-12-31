"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { chooseGmailClient } from "@job-finder/gmail-client/choose-gmail-client";
import { storeOauthState } from "@job-finder/gmail-client/oauth-state";
import { redirect } from "next/navigation";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function connectGmail(): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const state = storeOauthState(getSharedDatabase(process.env));
  redirect(chooseGmailClient(process.env).client.consentAddress(state));
}
