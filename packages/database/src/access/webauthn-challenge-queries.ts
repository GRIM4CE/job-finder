import type { Database } from "../database-connection.ts";

export type WebauthnChallengeRow = {
  readonly id: number;
  readonly challenge: string;
  readonly purpose: string;
  readonly expires_at: string;
};

export type NewWebauthnChallenge = {
  readonly challenge: string;
  readonly purpose: string;
  readonly expiresAt: string;
};

export function insertWebauthnChallenge(
  database: Database,
  challenge: NewWebauthnChallenge,
): WebauthnChallengeRow {
  return database
    .prepare(
      `INSERT INTO webauthn_challenge (challenge, purpose, expires_at)
       VALUES (?, ?, ?)
       RETURNING *`,
    )
    .get(
      challenge.challenge,
      challenge.purpose,
      challenge.expiresAt,
    ) as WebauthnChallengeRow;
}

export function deleteExpiredWebauthnChallenges(
  database: Database,
  now: string,
): void {
  database
    .prepare("DELETE FROM webauthn_challenge WHERE expires_at <= ?")
    .run(now);
}

export function deleteWebauthnChallenge(
  database: Database,
  challenge: string,
): WebauthnChallengeRow | undefined {
  return database
    .prepare("DELETE FROM webauthn_challenge WHERE challenge = ? RETURNING *")
    .get(challenge) as WebauthnChallengeRow | undefined;
}
