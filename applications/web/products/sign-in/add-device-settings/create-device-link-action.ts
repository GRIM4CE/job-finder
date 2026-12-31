"use server";

import { createDeviceInvite } from "@job-finder/sign-in/device-invite";
import { readSiteOriginSettings } from "@job-finder/sign-in/site-origin";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function createDeviceLink(): Promise<string | undefined> {
  if ((await requireSignedInAction()) === undefined) {
    return undefined;
  }
  const { siteOrigin } = readSiteOriginSettings(process.env);
  const code = createDeviceInvite(getSharedDatabase(process.env));
  return `${siteOrigin}/add-device?code=${code}`;
}
