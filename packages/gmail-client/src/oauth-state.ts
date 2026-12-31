import { randomBytes } from "node:crypto";
import type { Database } from "@job-finder/database/database-connection";
import {
  deleteExpiredOauthStates,
  deleteOauthState,
  insertOauthState,
} from "@job-finder/database/oauth-state-queries";
import { minutesAfter } from "@job-finder/utilities/moments";

const STATE_BYTES = 32;
const STATE_LIFETIME_MINUTES = 10;

export function storeOauthState(
  database: Database,
  now: Date = new Date(),
): string {
  deleteExpiredOauthStates(database, now.toISOString());
  const state = randomBytes(STATE_BYTES).toString("base64url");
  insertOauthState(database, {
    state,
    expiresAt: minutesAfter(now, STATE_LIFETIME_MINUTES).toISOString(),
  });
  return state;
}

// A state is accepted only once, so it is deleted whatever the outcome.
export function acceptOauthState(
  database: Database,
  state: string,
  now: Date = new Date(),
): boolean {
  const row = deleteOauthState(database, state);
  return row !== undefined && row.expires_at > now.toISOString();
}
