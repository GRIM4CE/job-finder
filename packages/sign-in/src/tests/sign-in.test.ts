import type { Database } from "@job-finder/database/database-connection";
import {
  findPasskeyByCredentialId,
  insertPasskey,
} from "@job-finder/database/passkey-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { requireSession } from "../session.ts";
import { isSignCountAccepted, recordSignIn } from "../sign-in.ts";

const CREATED = new Date("2026-12-09T21:40:26.000Z");
const SIGNED_IN = new Date("2026-12-10T08:00:00.000Z");

let database: Database;
let passkeyId: number;

function allRows(table: "passkey" | "session"): unknown[] {
  return database
    .prepare(`SELECT * FROM ${table}`)
    .all()
    .map((row) => ({ ...row }));
}

beforeEach(() => {
  database = openTestDatabase();
  passkeyId = insertPasskey(database, {
    credentialId: "credential-one",
    publicKey: new Uint8Array([1, 2, 3]),
    signCount: 3,
    transports: ["internal"],
    name: "Mac",
    createdAt: CREATED.toISOString(),
  }).id;
});

afterEach(() => {
  database.close();
});

describe("recordSignIn", () => {
  test("updates the passkey's sign count and last use, and creates a session for it", () => {
    const result = recordSignIn(database, passkeyId, 7, SIGNED_IN);

    expect(findPasskeyByCredentialId(database, "credential-one")).toMatchObject(
      { sign_count: 7, last_used_at: SIGNED_IN.toISOString() },
    );
    expect(result.session).toMatchObject({
      passkey_id: passkeyId,
      created_at: SIGNED_IN.toISOString(),
      revoked_at: null,
    });
    expect(allRows("session")).toHaveLength(1);
    expect(requireSession(database, result.token, SIGNED_IN)?.id).toBe(
      result.session.id,
    );
  });

  test("leaves nothing changed when creating the session fails", () => {
    const passkeysBefore = allRows("passkey");
    database.exec(
      "CREATE TEMP TRIGGER refuse_session BEFORE INSERT ON session BEGIN SELECT RAISE(ABORT, 'refused'); END",
    );

    expect(() => recordSignIn(database, passkeyId, 7, SIGNED_IN)).toThrow(
      /refused/,
    );

    expect(allRows("passkey")).toEqual(passkeysBefore);
    expect(allRows("session")).toEqual([]);
  });

  test("leaves nothing changed when the passkey does not exist", () => {
    const passkeysBefore = allRows("passkey");

    expect(() => recordSignIn(database, passkeyId + 1, 7, SIGNED_IN)).toThrow();

    expect(allRows("passkey")).toEqual(passkeysBefore);
    expect(allRows("session")).toEqual([]);
  });
});

describe("isSignCountAccepted", () => {
  test("accepts any count while the stored count is zero", () => {
    expect(isSignCountAccepted(0, 0)).toBe(true);
    expect(isSignCountAccepted(0, 5)).toBe(true);
  });

  test("accepts a returned count of zero", () => {
    expect(isSignCountAccepted(5, 0)).toBe(true);
  });

  test("accepts a higher returned count when both are above zero", () => {
    expect(isSignCountAccepted(5, 6)).toBe(true);
  });

  test("rejects a returned count that is not higher when both are above zero", () => {
    expect(isSignCountAccepted(5, 5)).toBe(false);
    expect(isSignCountAccepted(5, 4)).toBe(false);
  });
});
