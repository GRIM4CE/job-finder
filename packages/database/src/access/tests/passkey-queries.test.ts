import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  findMailAccount,
  saveMailAccount,
} from "../../mail/mail-account-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertDeviceInvite } from "../device-invite-queries.ts";
import {
  countPasskeys,
  deletePasskey,
  findPasskeyByCredentialId,
  insertPasskey,
  listPasskeyCredentialIds,
  listPasskeys,
  recordPasskeyUse,
  resetSignIn,
} from "../passkey-queries.ts";
import {
  findSessionByTokenHash,
  insertSession,
  revokeSession,
} from "../session-queries.ts";
import { insertWebauthnChallenge } from "../webauthn-challenge-queries.ts";

const CREATED = "2026-12-09T21:40:26.000Z";
const USED = "2026-12-10T08:00:00.000Z";
const EARLIER = "2026-12-01T08:00:00.000Z";

let database: Database;
let passkeyId: number;

beforeEach(() => {
  database = openTestDatabase();
  passkeyId = insertPasskey(database, {
    credentialId: "credential-one",
    publicKey: new Uint8Array([1, 2, 3]),
    signCount: 4,
    transports: ["internal"],
    name: "Mac",
    createdAt: CREATED,
  }).id;
});

afterEach(() => {
  database.close();
});

describe("findPasskeyByCredentialId", () => {
  test("returns the passkey with that credential id", () => {
    expect(findPasskeyByCredentialId(database, "credential-one")?.id).toBe(
      passkeyId,
    );
  });

  test("returns undefined for an unknown credential id", () => {
    expect(
      findPasskeyByCredentialId(database, "credential-two"),
    ).toBeUndefined();
  });
});

describe("recordPasskeyUse", () => {
  test("sets the sign count and the time of last use", () => {
    const row = recordPasskeyUse(database, passkeyId, 9, USED);
    expect(row).toMatchObject({ sign_count: 9, last_used_at: USED });
    expect(findPasskeyByCredentialId(database, "credential-one")).toMatchObject(
      { sign_count: 9, last_used_at: USED },
    );
  });

  test("throws for an unknown passkey id", () => {
    expect(() => recordPasskeyUse(database, passkeyId + 1, 9, USED)).toThrow();
  });
});

describe("listPasskeyCredentialIds", () => {
  test("lists every credential id in the order the passkeys were added", () => {
    insertPasskey(database, {
      credentialId: "credential-two",
      publicKey: new Uint8Array([4]),
      signCount: 0,
      transports: undefined,
      name: "iPhone",
      createdAt: CREATED,
    });

    expect(listPasskeyCredentialIds(database)).toEqual([
      "credential-one",
      "credential-two",
    ]);
  });
});

function addPasskey(credentialId: string, createdAt: string): number {
  return insertPasskey(database, {
    credentialId,
    publicKey: new Uint8Array([4]),
    signCount: 0,
    transports: undefined,
    name: "iPhone",
    createdAt,
  }).id;
}

function addSession(tokenHash: string, ownerId: number): number {
  return insertSession(database, {
    tokenHash,
    passkeyId: ownerId,
    createdAt: USED,
    expiresAt: USED,
  }).id;
}

function inviteRows(): unknown[] {
  return database.prepare("SELECT * FROM device_invite").all();
}

describe("listPasskeys", () => {
  test("lists oldest first, and by id when the times are the same", () => {
    const same = addPasskey("credential-two", CREATED);
    const oldest = addPasskey("credential-three", EARLIER);

    expect(listPasskeys(database).map((row) => row.id)).toEqual([
      oldest,
      passkeyId,
      same,
    ]);
  });
});

describe("deletePasskey", () => {
  test("removes the passkey and its sessions, revoked or not, only", () => {
    const otherId = addPasskey("credential-two", CREATED);
    addSession("live", passkeyId);
    revokeSession(database, addSession("revoked", passkeyId), USED);
    addSession("other", otherId);
    insertDeviceInvite(database, {
      codeHash: "hash",
      createdAt: CREATED,
      expiresAt: USED,
    });
    const invitesBefore = inviteRows();

    deletePasskey(database, passkeyId);

    expect(listPasskeys(database).map((row) => row.id)).toEqual([otherId]);
    expect(findSessionByTokenHash(database, "live")).toBeUndefined();
    expect(findSessionByTokenHash(database, "revoked")).toBeUndefined();
    expect(findSessionByTokenHash(database, "other")?.passkey_id).toBe(otherId);
    expect(inviteRows()).toEqual(invitesBefore);
  });

  test("changes nothing for an id no passkey has", () => {
    addSession("live", passkeyId);

    deletePasskey(database, passkeyId + 1);

    expect(countPasskeys(database)).toBe(1);
    expect(findSessionByTokenHash(database, "live")).toBeDefined();
  });
});

function rowCount(table: string): number {
  const row = database
    .prepare(`SELECT count(*) AS row_count FROM ${table}`)
    .get() as { row_count: number };
  return row.row_count;
}

describe("resetSignIn", () => {
  test("empties the four sign-in tables, counts what it deleted and keeps the rest", () => {
    const otherId = addPasskey("credential-two", CREATED);
    addSession("live", passkeyId);
    revokeSession(database, addSession("revoked", passkeyId), USED);
    addSession("other", otherId);
    insertWebauthnChallenge(database, {
      challenge: "challenge",
      purpose: "authentication",
      expiresAt: USED,
    });
    insertDeviceInvite(database, {
      codeHash: "hash",
      createdAt: CREATED,
      expiresAt: USED,
    });
    saveMailAccount(database, {
      address: "owner@example.test",
      refreshTokenEnc: new Uint8Array([1]),
      labelFilter: "Job alerts",
      savedAt: CREATED,
    });

    expect(resetSignIn(database)).toEqual({
      passkeyCount: 2,
      sessionCount: 3,
    });

    expect(rowCount("passkey")).toBe(0);
    expect(rowCount("session")).toBe(0);
    expect(rowCount("webauthn_challenge")).toBe(0);
    expect(rowCount("device_invite")).toBe(0);
    expect(findMailAccount(database)?.address).toBe("owner@example.test");
  });

  test("returns two zeros when there is nothing to delete", () => {
    const empty = openTestDatabase();

    expect(resetSignIn(empty)).toEqual({ passkeyCount: 0, sessionCount: 0 });

    empty.close();
  });
});
