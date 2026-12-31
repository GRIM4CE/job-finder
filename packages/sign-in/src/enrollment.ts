import { createHash } from "node:crypto";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  countPasskeys,
  insertPasskey,
  type NewPasskey,
} from "@job-finder/database/passkey-queries";
import { createSession, type NewSessionResult } from "./session.ts";

const USER_ID_BYTES = 16;

export type EnrolledPasskey = Omit<NewPasskey, "createdAt">;

// Enrolling without a session is allowed only while no passkey exists.
export function isEnrollmentAllowed(database: Database): boolean {
  return countPasskeys(database) === 0;
}

// It comes from the owner login, so it is the same on every enrollment.
export function ownerUserId(ownerLogin: string): Uint8Array<ArrayBuffer> {
  const digest = createHash("sha256").update(ownerLogin.toLowerCase()).digest();
  return new Uint8Array(digest.subarray(0, USER_ID_BYTES));
}

// The same transaction checks that no passkey exists yet. Undefined, with
// nothing stored, means one does.
export function enrollFirstPasskey(
  database: Database,
  passkey: EnrolledPasskey,
  now: Date = new Date(),
): NewSessionResult | undefined {
  return runInTransaction(database, () => {
    if (!isEnrollmentAllowed(database)) {
      return undefined;
    }
    const stored = insertPasskey(database, {
      ...passkey,
      createdAt: now.toISOString(),
    });
    return createSession(database, stored.id, now);
  });
}
