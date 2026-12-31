import { randomBytes } from "node:crypto";
import type { Database } from "@job-finder/database/database-connection";
import {
  extendSession,
  findSessionByTokenHash,
  insertSession,
  type SessionRow,
} from "@job-finder/database/session-queries";
import { daysAfter } from "@job-finder/utilities/moments";
import { hashToken } from "./token-hash.ts";

const TOKEN_BYTES = 32;
const SESSION_LIFETIME_DAYS = 30;
const SECONDS_PER_DAY = 86_400;
const SESSION_LIFETIME_SECONDS = SESSION_LIFETIME_DAYS * SECONDS_PER_DAY;
// A session seen more recently than this is not written again.
const SESSION_TOUCH_INTERVAL_MILLISECONDS = 60_000;

export const SESSION_COOKIE_NAME = "__Host-jf_session";

// The cookie is set again with these each time, so its Max-Age slides with the
// session.
export const SESSION_COOKIE_ATTRIBUTES = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
  maxAge: SESSION_LIFETIME_SECONDS,
} as const;

export type NewSessionResult = {
  readonly token: string;
  readonly session: SessionRow;
};

export function createSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

function expiryFrom(now: Date): string {
  return daysAfter(now, SESSION_LIFETIME_DAYS).toISOString();
}

// Only the token's hash is stored. The token itself goes to the browser once,
// in the cookie.
export function createSession(
  database: Database,
  passkeyId: number,
  now: Date = new Date(),
): NewSessionResult {
  const token = createSessionToken();
  const session = insertSession(database, {
    tokenHash: hashToken(token),
    passkeyId,
    createdAt: now.toISOString(),
    expiresAt: expiryFrom(now),
  });
  return { token, session };
}

// The web app calls this several times per page, so a session seen less than a
// minute ago is returned with no write. It never throws for a bad token.
export function requireSession(
  database: Database,
  token: string | null | undefined,
  now: Date = new Date(),
): SessionRow | undefined {
  if (typeof token !== "string" || token.length === 0) {
    return undefined;
  }
  const session = findSessionByTokenHash(database, hashToken(token));
  const nowText = now.toISOString();
  if (
    session === undefined ||
    session.revoked_at !== null ||
    session.expires_at <= nowText
  ) {
    return undefined;
  }
  const sinceLastSeen = now.getTime() - Date.parse(session.last_seen_at);
  if (sinceLastSeen < SESSION_TOUCH_INTERVAL_MILLISECONDS) {
    return session;
  }
  return extendSession(database, session.id, nowText, expiryFrom(now));
}
