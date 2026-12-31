import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertPasskey } from "../passkey-queries.ts";
import {
  findSessionByTokenHash,
  insertSession,
  revokeSession,
} from "../session-queries.ts";

const CREATED = "2026-12-09T21:40:26.000Z";
const EXPIRES = "2027-01-08T21:40:26.000Z";
const FIRST_REVOCATION = "2026-12-10T08:00:00.000Z";
const SECOND_REVOCATION = "2026-12-11T08:00:00.000Z";

let database: Database;
let passkeyId: number;

beforeEach(() => {
  database = openTestDatabase();
  passkeyId = insertPasskey(database, {
    credentialId: "credential-one",
    publicKey: new Uint8Array([1, 2, 3]),
    signCount: 0,
    transports: ["internal"],
    name: "Mac",
    createdAt: CREATED,
  }).id;
});

afterEach(() => {
  database.close();
});

function addSession(tokenHash: string): number {
  return insertSession(database, {
    tokenHash,
    passkeyId,
    createdAt: CREATED,
    expiresAt: EXPIRES,
  }).id;
}

describe("revokeSession", () => {
  test("sets revoked_at on that session only", () => {
    const revoked = addSession("hash-one");
    addSession("hash-two");

    revokeSession(database, revoked, FIRST_REVOCATION);

    expect(findSessionByTokenHash(database, "hash-one")?.revoked_at).toBe(
      FIRST_REVOCATION,
    );
    expect(findSessionByTokenHash(database, "hash-two")?.revoked_at).toBeNull();
  });

  test("changes nothing when the session is already revoked", () => {
    const sessionId = addSession("hash-one");
    revokeSession(database, sessionId, FIRST_REVOCATION);
    const before = database.prepare("SELECT * FROM session").all();

    revokeSession(database, sessionId, SECOND_REVOCATION);

    expect(database.prepare("SELECT * FROM session").all()).toEqual(before);
    expect(findSessionByTokenHash(database, "hash-one")?.revoked_at).toBe(
      FIRST_REVOCATION,
    );
  });
});
