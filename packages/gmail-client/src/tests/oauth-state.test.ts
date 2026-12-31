import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "@job-finder/database/database-connection";
import { acceptOauthState, storeOauthState } from "../oauth-state.ts";

const NOW = new Date("2026-12-10T09:00:00.000Z");
const NINE_MINUTES = 9 * 60_000;
const TEN_MINUTES = 10 * 60_000;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("the OAuth state", () => {
  test("is a 32-byte base64url value, different each time", () => {
    const first = storeOauthState(database, NOW);
    const second = storeOauthState(database, NOW);

    expect(first).toMatch(/^[\w-]{43}$/);
    expect(second).not.toBe(first);
  });

  test("is accepted once and refused the second time", () => {
    const state = storeOauthState(database, NOW);

    expect(acceptOauthState(database, state, NOW)).toBe(true);
    expect(acceptOauthState(database, state, NOW)).toBe(false);
  });

  test("is accepted up to ten minutes after it was stored", () => {
    const state = storeOauthState(database, NOW);

    expect(
      acceptOauthState(database, state, new Date(NOW.getTime() + NINE_MINUTES)),
    ).toBe(true);
  });

  test("is refused when it is ten minutes old, and is deleted by the attempt", () => {
    const state = storeOauthState(database, NOW);
    const later = new Date(NOW.getTime() + TEN_MINUTES);

    expect(acceptOauthState(database, state, later)).toBe(false);
    expect(acceptOauthState(database, state, NOW)).toBe(false);
  });

  test("is refused when it was never stored", () => {
    expect(acceptOauthState(database, "not-a-stored-state", NOW)).toBe(false);
  });

  test("storing a new one deletes the expired ones", () => {
    storeOauthState(database, NOW);
    const later = new Date(NOW.getTime() + TEN_MINUTES);

    storeOauthState(database, later);

    const row = database
      .prepare("SELECT count(*) AS state_count FROM oauth_state")
      .get() as { state_count: number };
    expect(row.state_count).toBe(1);
  });
});
