import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  deleteExpiredDeviceInvites,
  findDeviceInviteByCodeHash,
  insertDeviceInvite,
  markDeviceInviteUsed,
} from "../device-invite-queries.ts";

const CREATED = "2026-12-10T09:00:00.000Z";
const EXPIRES = "2026-12-10T09:05:00.000Z";
const USED = "2026-12-10T09:01:00.000Z";

let database: Database;
let inviteId: number;

beforeEach(() => {
  database = openTestDatabase();
  inviteId = insertDeviceInvite(database, {
    codeHash: "hash-one",
    createdAt: CREATED,
    expiresAt: EXPIRES,
  }).id;
});

afterEach(() => {
  database.close();
});

describe("insertDeviceInvite", () => {
  test("stores an unused invitation", () => {
    expect({ ...findDeviceInviteByCodeHash(database, "hash-one") }).toEqual({
      id: inviteId,
      code_hash: "hash-one",
      created_at: CREATED,
      expires_at: EXPIRES,
      used_at: null,
    });
  });

  test("refuses a second invitation with the same hash", () => {
    expect(() =>
      insertDeviceInvite(database, {
        codeHash: "hash-one",
        createdAt: CREATED,
        expiresAt: EXPIRES,
      }),
    ).toThrow();
  });
});

describe("findDeviceInviteByCodeHash", () => {
  test("returns undefined for an unknown hash", () => {
    expect(findDeviceInviteByCodeHash(database, "other")).toBeUndefined();
  });
});

describe("markDeviceInviteUsed", () => {
  test("marks an unused invitation used once", () => {
    expect(markDeviceInviteUsed(database, inviteId, USED)?.used_at).toBe(USED);
    expect(markDeviceInviteUsed(database, inviteId, EXPIRES)).toBeUndefined();
    expect(findDeviceInviteByCodeHash(database, "hash-one")?.used_at).toBe(
      USED,
    );
  });
});

describe("deleteExpiredDeviceInvites", () => {
  test("deletes invitations that expire at or before the time given", () => {
    deleteExpiredDeviceInvites(database, CREATED);
    expect(findDeviceInviteByCodeHash(database, "hash-one")).toBeDefined();

    deleteExpiredDeviceInvites(database, EXPIRES);
    expect(findDeviceInviteByCodeHash(database, "hash-one")).toBeUndefined();
  });
});
