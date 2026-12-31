import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  deleteExpiredOauthStates,
  deleteOauthState,
  insertOauthState,
} from "../oauth-state-queries.ts";

const NOW = "2026-12-10T09:00:00.000Z";
const LATER = "2026-12-10T09:10:00.000Z";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("the oauth_state queries", () => {
  test("insert a state and delete it once, returning the row", () => {
    const inserted = insertOauthState(database, {
      state: "one",
      expiresAt: LATER,
    });

    expect(deleteOauthState(database, "one")).toEqual(inserted);
    expect(deleteOauthState(database, "one")).toBeUndefined();
  });

  test("refuse a second row with the same state", () => {
    insertOauthState(database, { state: "one", expiresAt: LATER });

    expect(() =>
      insertOauthState(database, { state: "one", expiresAt: LATER }),
    ).toThrow();
  });

  test("delete only the states that have expired", () => {
    insertOauthState(database, { state: "old", expiresAt: NOW });
    insertOauthState(database, { state: "new", expiresAt: LATER });

    deleteExpiredOauthStates(database, NOW);

    expect(deleteOauthState(database, "old")).toBeUndefined();
    expect(deleteOauthState(database, "new")?.state).toBe("new");
  });
});
