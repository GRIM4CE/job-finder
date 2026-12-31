import { isEnrollmentAllowed } from "@job-finder/sign-in/enrollment";
import {
  requireSession,
  SESSION_COOKIE_ATTRIBUTES,
  SESSION_COOKIE_NAME,
} from "@job-finder/sign-in/session";
import {
  isSiteOrigin,
  readSiteOriginSettings,
} from "@job-finder/sign-in/site-origin";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import type { SessionRow } from "@job-finder/database/session-queries";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

const EXPIRED_NOW = 0;

// Never redirects, for the screens and actions that answer a signed-out browser
// themselves.
export async function readSession(): Promise<SessionRow | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  return requireSession(getSharedDatabase(process.env), token);
}

// Every signed-in page, and every component that reads data, calls this before
// it reads or renders: the request middleware is not the only check (record
// 0003). One render checks the database once.
export const requireSignedInSession = cache(async (): Promise<SessionRow> => {
  const session = await readSession();
  if (session === undefined) {
    const database = getSharedDatabase(process.env);
    redirect(isEnrollmentAllowed(database) ? "/setup" : "/signin");
  }
  return session;
});

// Every server action starts with this (record 0003). Undefined means the
// Origin header is not APP_ORIGIN, and the action must change nothing.
export async function requireSignedInAction(): Promise<SessionRow | undefined> {
  const { siteOrigin } = readSiteOriginSettings(process.env);
  if (!isSiteOrigin((await headers()).get("origin"), siteOrigin)) {
    return undefined;
  }
  return requireSignedInSession();
}

// A __Host- cookie is only replaced by one set with the same attributes.
export async function clearSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE_NAME, "", {
    ...SESSION_COOKIE_ATTRIBUTES,
    maxAge: EXPIRED_NOW,
  });
}
