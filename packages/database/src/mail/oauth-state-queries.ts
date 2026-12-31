import type { Database } from "../database-connection.ts";

export type OauthStateRow = {
  readonly id: number;
  readonly state: string;
  readonly expires_at: string;
};

export type NewOauthState = {
  readonly state: string;
  readonly expiresAt: string;
};

export function insertOauthState(
  database: Database,
  state: NewOauthState,
): OauthStateRow {
  return database
    .prepare(
      `INSERT INTO oauth_state (state, expires_at)
       VALUES (?, ?)
       RETURNING *`,
    )
    .get(state.state, state.expiresAt) as OauthStateRow;
}

export function deleteExpiredOauthStates(
  database: Database,
  now: string,
): void {
  database.prepare("DELETE FROM oauth_state WHERE expires_at <= ?").run(now);
}

export function deleteOauthState(
  database: Database,
  state: string,
): OauthStateRow | undefined {
  return database
    .prepare("DELETE FROM oauth_state WHERE state = ? RETURNING *")
    .get(state) as OauthStateRow | undefined;
}
