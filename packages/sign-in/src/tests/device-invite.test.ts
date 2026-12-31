import type { Database } from "@job-finder/database/database-connection";
import { countPasskeys } from "@job-finder/database/passkey-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  DEVICE_INVITE_LIFETIME_MINUTES,
  createDeviceInvite,
  enrollPasskeyWithInvite,
  isDeviceInviteUsable,
} from "../device-invite.ts";
import type { EnrolledPasskey } from "../enrollment.ts";
import { requireSession } from "../session.ts";

const NOW = new Date("2026-12-10T09:00:00.000Z");
const AT_EXPIRY = minutesAfter(NOW, DEVICE_INVITE_LIFETIME_MINUTES);
const JUST_BEFORE_EXPIRY = new Date(AT_EXPIRY.getTime() - 1);

const PASSKEY: EnrolledPasskey = {
  credentialId: "credential-two",
  publicKey: new Uint8Array([4, 5, 6]),
  signCount: 0,
  transports: ["internal"],
  name: "iPhone",
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("createDeviceInvite", () => {
  test("returns a code that works until five minutes have passed", () => {
    const code = createDeviceInvite(database, NOW);

    expect(isDeviceInviteUsable(database, code, NOW)).toBe(true);
    expect(isDeviceInviteUsable(database, code, JUST_BEFORE_EXPIRY)).toBe(true);
    expect(isDeviceInviteUsable(database, code, AT_EXPIRY)).toBe(false);
  });

  test("stores only a hash of the code", () => {
    const code = createDeviceInvite(database, NOW);

    const row = database.prepare("SELECT * FROM device_invite").get();
    expect(JSON.stringify(row)).not.toContain(code);
  });

  test("gives each invitation its own code", () => {
    expect(createDeviceInvite(database, NOW)).not.toBe(
      createDeviceInvite(database, NOW),
    );
  });

  test("deletes expired invitations when it makes a new one", () => {
    createDeviceInvite(database, NOW);
    createDeviceInvite(database, AT_EXPIRY);

    const count = database
      .prepare("SELECT count(*) AS invite_count FROM device_invite")
      .get() as { invite_count: number };
    expect(count.invite_count).toBe(1);
  });
});

describe("isDeviceInviteUsable", () => {
  test.each([undefined, null, "", "not-a-real-code"])(
    "is false for the code %j",
    (code) => {
      createDeviceInvite(database, NOW);
      expect(isDeviceInviteUsable(database, code, NOW)).toBe(false);
    },
  );
});

describe("enrollPasskeyWithInvite", () => {
  test("stores the passkey and a session that requireSession accepts", () => {
    const code = createDeviceInvite(database, NOW);

    const result = enrollPasskeyWithInvite(database, code, PASSKEY, NOW);

    expect(countPasskeys(database)).toBe(1);
    expect(result?.session.passkey_id).toBe(1);
    expect(requireSession(database, result?.token, NOW)?.id).toBe(
      result?.session.id,
    );
  });

  test("works once: a second use stores nothing", () => {
    const code = createDeviceInvite(database, NOW);
    enrollPasskeyWithInvite(database, code, PASSKEY, NOW);

    const second = enrollPasskeyWithInvite(
      database,
      code,
      { ...PASSKEY, credentialId: "credential-three" },
      NOW,
    );

    expect(second).toBeUndefined();
    expect(countPasskeys(database)).toBe(1);
    expect(isDeviceInviteUsable(database, code, NOW)).toBe(false);
  });

  test("stores nothing for an expired code", () => {
    const code = createDeviceInvite(database, NOW);

    expect(
      enrollPasskeyWithInvite(database, code, PASSKEY, AT_EXPIRY),
    ).toBeUndefined();
    expect(countPasskeys(database)).toBe(0);
  });

  test("stores nothing for an unknown code", () => {
    createDeviceInvite(database, NOW);

    expect(
      enrollPasskeyWithInvite(database, "wrong", PASSKEY, NOW),
    ).toBeUndefined();
    expect(countPasskeys(database)).toBe(0);
  });

  test("keeps the invitation when the passkey cannot be stored", () => {
    const code = createDeviceInvite(database, NOW);
    enrollPasskeyWithInvite(database, code, PASSKEY, NOW);
    const second = createDeviceInvite(database, NOW);

    expect(() =>
      enrollPasskeyWithInvite(database, second, PASSKEY, NOW),
    ).toThrow();
    expect(isDeviceInviteUsable(database, second, NOW)).toBe(true);
  });
});
