import { randomBytes } from "node:crypto";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  type DeviceInviteRow,
  deleteExpiredDeviceInvites,
  findDeviceInviteByCodeHash,
  insertDeviceInvite,
  markDeviceInviteUsed,
} from "@job-finder/database/device-invite-queries";
import { insertPasskey } from "@job-finder/database/passkey-queries";
import { minutesAfter } from "@job-finder/utilities/moments";
import type { EnrolledPasskey } from "./enrollment.ts";
import { createSession, type NewSessionResult } from "./session.ts";
import { hashToken } from "./token-hash.ts";

const CODE_BYTES = 32;
export const DEVICE_INVITE_LIFETIME_MINUTES = 5;

// The code is shown once; only its hash is stored.
export function createDeviceInvite(
  database: Database,
  now: Date = new Date(),
): string {
  deleteExpiredDeviceInvites(database, now.toISOString());
  const code = randomBytes(CODE_BYTES).toString("base64url");
  insertDeviceInvite(database, {
    codeHash: hashToken(code),
    createdAt: now.toISOString(),
    expiresAt: minutesAfter(now, DEVICE_INVITE_LIFETIME_MINUTES).toISOString(),
  });
  return code;
}

function findUsableInvite(
  database: Database,
  code: string | null | undefined,
  now: Date,
): DeviceInviteRow | undefined {
  if (typeof code !== "string" || code.length === 0) {
    return undefined;
  }
  const invite = findDeviceInviteByCodeHash(database, hashToken(code));
  return invite !== undefined &&
    invite.used_at === null &&
    invite.expires_at > now.toISOString()
    ? invite
    : undefined;
}

// It uses nothing up.
export function isDeviceInviteUsable(
  database: Database,
  code: string | null | undefined,
  now: Date = new Date(),
): boolean {
  return findUsableInvite(database, code, now) !== undefined;
}

// Undefined, with nothing stored, means the code is unknown, expired or already
// used.
export function enrollPasskeyWithInvite(
  database: Database,
  code: string,
  passkey: EnrolledPasskey,
  now: Date = new Date(),
): NewSessionResult | undefined {
  return runInTransaction(database, () => {
    const invite = findUsableInvite(database, code, now);
    if (
      invite === undefined ||
      markDeviceInviteUsed(database, invite.id, now.toISOString()) === undefined
    ) {
      return undefined;
    }
    const stored = insertPasskey(database, {
      ...passkey,
      createdAt: now.toISOString(),
    });
    return createSession(database, stored.id, now);
  });
}
