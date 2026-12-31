import { createHash } from "node:crypto";
import type { Database } from "@job-finder/database/database-connection";
import { insertPasskey } from "@job-finder/database/passkey-queries";
import {
  findSessionByTokenHash,
  revokeSession,
} from "@job-finder/database/session-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createSession, requireSession } from "../session.ts";
import { hashToken } from "../token-hash.ts";

const CREATED = new Date("2026-12-09T21:40:26.000Z");
const THIRTY_DAYS_LATER = "2027-01-08T21:40:26.000Z";
const BASE64URL_OF_32_BYTES = /^[\w-]{43}$/;

let database: Database;
let passkeyId: number;

function allSessionRows(): Record<string, unknown>[] {
  return database.prepare("SELECT * FROM session").all();
}

beforeEach(() => {
  database = openTestDatabase();
  passkeyId = insertPasskey(database, {
    credentialId: "credential-one",
    publicKey: new Uint8Array([1, 2, 3]),
    signCount: 0,
    transports: ["internal"],
    name: "Mac",
    createdAt: CREATED.toISOString(),
  }).id;
});

afterEach(() => {
  database.close();
});

describe("createSession", () => {
  test("stores the SHA-256 hash of the token and not the token, expiring 30 days ahead", () => {
    const { token, session } = createSession(database, passkeyId, CREATED);

    expect(token).toMatch(BASE64URL_OF_32_BYTES);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    const expectedHash = createHash("sha256").update(token).digest("hex");
    expect(session.token_hash).toBe(expectedHash);
    expect(session.passkey_id).toBe(passkeyId);
    expect(session.created_at).toBe(CREATED.toISOString());
    expect(session.last_seen_at).toBe(CREATED.toISOString());
    expect(session.expires_at).toBe(THIRTY_DAYS_LATER);
    expect(session.revoked_at).toBeNull();

    const stored = JSON.stringify(allSessionRows());
    expect(stored).not.toContain(token);
    expect(stored).toContain(expectedHash);
  });

  test("gives each session a different token", () => {
    const first = createSession(database, passkeyId, CREATED);
    const second = createSession(database, passkeyId, CREATED);
    expect(first.token).not.toBe(second.token);
  });
});

describe("requireSession", () => {
  test("returns the session for a valid token and slides its expiry", () => {
    const { token, session } = createSession(database, passkeyId, CREATED);
    const later = new Date("2026-12-20T08:00:00.000Z");

    const result = requireSession(database, token, later);

    expect(result?.id).toBe(session.id);
    expect(result?.last_seen_at).toBe("2026-12-20T08:00:00.000Z");
    expect(result?.expires_at).toBe("2027-01-19T08:00:00.000Z");
    expect(findSessionByTokenHash(database, hashToken(token))).toMatchObject({
      last_seen_at: "2026-12-20T08:00:00.000Z",
      expires_at: "2027-01-19T08:00:00.000Z",
    });
  });

  test("does not write when the session was seen less than a minute ago, and returns it as read", () => {
    const { token, session } = createSession(database, passkeyId, CREATED);
    const before = allSessionRows();
    const justUnderMinute = new Date(CREATED.getTime() + 59_999);

    const result = requireSession(database, token, justUnderMinute);

    expect(result).toEqual(session);
    expect(allSessionRows()).toEqual(before);
  });

  test("writes again once a minute has passed since the session was last seen", () => {
    const { token } = createSession(database, passkeyId, CREATED);
    const atMinute = new Date(CREATED.getTime() + 60_000);

    const result = requireSession(database, token, atMinute);

    expect(result?.last_seen_at).toBe(atMinute.toISOString());
    expect(result?.expires_at).toBe("2027-01-08T21:41:26.000Z");
  });

  test("reports no session for a missing token, without throwing", () => {
    expect(requireSession(database, undefined, CREATED)).toBeUndefined();
    expect(requireSession(database, null, CREATED)).toBeUndefined();
    expect(requireSession(database, "", CREATED)).toBeUndefined();
  });

  test("reports no session for an unknown token, without throwing", () => {
    createSession(database, passkeyId, CREATED);
    expect(
      requireSession(database, "not-a-token-anyone-was-given", CREATED),
    ).toBeUndefined();
  });

  test("reports no session for an expired session and leaves it unchanged", () => {
    const { token } = createSession(database, passkeyId, CREATED);
    const before = allSessionRows();
    const expiry = new Date(THIRTY_DAYS_LATER);
    const afterExpiry = new Date(expiry.getTime() + 1);

    expect(requireSession(database, token, expiry)).toBeUndefined();
    expect(requireSession(database, token, afterExpiry)).toBeUndefined();
    expect(allSessionRows()).toEqual(before);
  });

  test("after revoking a session, reports no session for its token while another session for the same passkey still works", () => {
    const revoked = createSession(database, passkeyId, CREATED);
    const other = createSession(database, passkeyId, CREATED);
    const revokedAt = "2026-12-10T00:00:00.000Z";
    const later = new Date("2026-12-11T00:00:00.000Z");

    revokeSession(database, revoked.session.id, revokedAt);

    expect(
      findSessionByTokenHash(database, hashToken(revoked.token))?.revoked_at,
    ).toBe(revokedAt);
    expect(requireSession(database, revoked.token, later)).toBeUndefined();
    expect(requireSession(database, other.token, later)?.id).toBe(
      other.session.id,
    );
  });
});
