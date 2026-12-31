import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { recordPasskeyUse } from "@job-finder/database/passkey-queries";
import { createSession, type NewSessionResult } from "./session.ts";

// A sign count protects against a cloned authenticator. Many passkeys always
// report zero, so the count is checked only when both counts are above zero,
// and then the returned one must be higher.
export function isSignCountAccepted(
  storedCount: number,
  returnedCount: number,
): boolean {
  return (
    storedCount === 0 || returnedCount === 0 || returnedCount > storedCount
  );
}

export function recordSignIn(
  database: Database,
  passkeyId: number,
  signCount: number,
  now: Date = new Date(),
): NewSessionResult {
  return runInTransaction(database, () => {
    recordPasskeyUse(database, passkeyId, signCount, now.toISOString());
    return createSession(database, passkeyId, now);
  });
}
