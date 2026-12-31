import type { Database } from "../database-connection.ts";

export type SessionRow = {
  readonly id: number;
  readonly token_hash: string;
  readonly passkey_id: number;
  readonly created_at: string;
  readonly last_seen_at: string;
  readonly expires_at: string;
  readonly revoked_at: string | null;
};

export type NewSession = {
  readonly tokenHash: string;
  readonly passkeyId: number;
  readonly createdAt: string;
  readonly expiresAt: string;
};

export function insertSession(
  database: Database,
  session: NewSession,
): SessionRow {
  return database
    .prepare(
      `INSERT INTO session
         (token_hash, passkey_id, created_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      session.tokenHash,
      session.passkeyId,
      session.createdAt,
      session.createdAt,
      session.expiresAt,
    ) as SessionRow;
}

export function findSessionByTokenHash(
  database: Database,
  tokenHash: string,
): SessionRow | undefined {
  return database
    .prepare("SELECT * FROM session WHERE token_hash = ?")
    .get(tokenHash) as SessionRow | undefined;
}

export function extendSession(
  database: Database,
  sessionId: number,
  lastSeenAt: string,
  expiresAt: string,
): SessionRow {
  return database
    .prepare(
      `UPDATE session SET last_seen_at = ?, expires_at = ?
       WHERE id = ?
       RETURNING *`,
    )
    .get(lastSeenAt, expiresAt, sessionId) as SessionRow;
}

// A session that is already revoked keeps its first revocation time.
export function revokeSession(
  database: Database,
  sessionId: number,
  revokedAt: string,
): void {
  database
    .prepare(
      "UPDATE session SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
    )
    .run(revokedAt, sessionId);
}
