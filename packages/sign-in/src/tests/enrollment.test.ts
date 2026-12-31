import { createHash } from "node:crypto";
import type { Database } from "@job-finder/database/database-connection";
import { countPasskeys } from "@job-finder/database/passkey-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type EnrolledPasskey,
  enrollFirstPasskey,
  isEnrollmentAllowed,
  ownerUserId,
} from "../enrollment.ts";
import { requireSession } from "../session.ts";

const NOW = new Date("2026-12-09T21:40:26.000Z");

const PASSKEY: EnrolledPasskey = {
  credentialId: "credential-one",
  publicKey: new Uint8Array([1, 2, 3]),
  signCount: 0,
  transports: ["internal", "hybrid"],
  name: "Mac",
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("isEnrollmentAllowed", () => {
  test("is true while no passkey exists", () => {
    expect(isEnrollmentAllowed(database)).toBe(true);
  });

  test("is false once a passkey exists", () => {
    enrollFirstPasskey(database, PASSKEY, NOW);
    expect(isEnrollmentAllowed(database)).toBe(false);
  });
});

describe("enrollFirstPasskey", () => {
  test("stores the passkey and a session that requireSession accepts", () => {
    const result = enrollFirstPasskey(database, PASSKEY, NOW);

    const passkey = database.prepare("SELECT * FROM passkey").get();
    expect({ ...passkey }).toEqual({
      id: 1,
      credential_id: "credential-one",
      public_key: new Uint8Array([1, 2, 3]),
      sign_count: 0,
      transports: '["internal","hybrid"]',
      name: "Mac",
      created_at: NOW.toISOString(),
      last_used_at: null,
    });
    expect(result?.session.passkey_id).toBe(1);
    expect(requireSession(database, result?.token, NOW)?.id).toBe(
      result?.session.id,
    );
  });

  test("stores no transports when the browser reported none", () => {
    enrollFirstPasskey(database, { ...PASSKEY, transports: undefined }, NOW);
    expect(
      database.prepare("SELECT transports FROM passkey").get(),
    ).toMatchObject({ transports: null });
  });

  test("stores nothing and returns undefined when a passkey already exists", () => {
    enrollFirstPasskey(database, PASSKEY, NOW);

    const second = enrollFirstPasskey(
      database,
      { ...PASSKEY, credentialId: "credential-two" },
      NOW,
    );

    expect(second).toBeUndefined();
    expect(countPasskeys(database)).toBe(1);
    expect(
      database.prepare("SELECT count(*) AS total FROM session").get(),
    ).toMatchObject({ total: 1 });
  });
});

describe("ownerUserId", () => {
  test("is the first 16 bytes of the SHA-256 of the lowercased login", () => {
    const digest = createHash("sha256").update("owner@example.com").digest();
    expect(ownerUserId("Owner@Example.com")).toEqual(
      new Uint8Array(digest.subarray(0, 16)),
    );
    expect(ownerUserId("owner@example.com")).toHaveLength(16);
  });
});
