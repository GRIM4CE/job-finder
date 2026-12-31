import type { Database } from "@job-finder/database/database-connection";
import {
  deleteExpiredWebauthnChallenges,
  deleteWebauthnChallenge,
  insertWebauthnChallenge,
} from "@job-finder/database/webauthn-challenge-queries";
import { minutesAfter } from "@job-finder/utilities/moments";

export type ChallengePurpose = "enroll" | "add_device" | "sign_in";

const CHALLENGE_LIFETIME_MINUTES = 5;

export function storeChallenge(
  database: Database,
  challenge: string,
  purpose: ChallengePurpose,
  now: Date = new Date(),
): void {
  deleteExpiredWebauthnChallenges(database, now.toISOString());
  insertWebauthnChallenge(database, {
    challenge,
    purpose,
    expiresAt: minutesAfter(now, CHALLENGE_LIFETIME_MINUTES).toISOString(),
  });
}

// A challenge is accepted only once, so it is deleted whatever the outcome.
export function consumeChallenge(
  database: Database,
  challenge: string,
  purpose: ChallengePurpose,
  now: Date = new Date(),
): boolean {
  const row = deleteWebauthnChallenge(database, challenge);
  return (
    row !== undefined &&
    row.purpose === purpose &&
    row.expires_at > now.toISOString()
  );
}
