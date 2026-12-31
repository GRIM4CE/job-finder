import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { consumeChallenge, storeChallenge } from "../webauthn-challenge.ts";

const ISSUED = new Date("2026-12-09T21:40:26.000Z");
const FOUR_MINUTES_LATER = new Date("2026-12-09T21:44:26.000Z");
const FIVE_MINUTES_LATER = new Date("2026-12-09T21:45:26.000Z");

let database: Database;

function storedChallenges(): unknown[] {
  return database
    .prepare("SELECT challenge, purpose, expires_at FROM webauthn_challenge")
    .all()
    .map((row) => ({ ...row }));
}

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("a stored challenge", () => {
  test("is stored with its purpose, expiring five minutes later", () => {
    storeChallenge(database, "challenge-one", "enroll", ISSUED);
    expect(storedChallenges()).toEqual([
      {
        challenge: "challenge-one",
        purpose: "enroll",
        expires_at: "2026-12-09T21:45:26.000Z",
      },
    ]);
  });

  test("is accepted once before it expires and is gone afterward", () => {
    storeChallenge(database, "challenge-one", "enroll", ISSUED);

    expect(
      consumeChallenge(database, "challenge-one", "enroll", FOUR_MINUTES_LATER),
    ).toBe(true);
    expect(storedChallenges()).toEqual([]);
    expect(
      consumeChallenge(database, "challenge-one", "enroll", FOUR_MINUTES_LATER),
    ).toBe(false);
  });

  test("is rejected once it has expired, and deleted", () => {
    storeChallenge(database, "challenge-one", "enroll", ISSUED);

    expect(
      consumeChallenge(database, "challenge-one", "enroll", FIVE_MINUTES_LATER),
    ).toBe(false);
    expect(storedChallenges()).toEqual([]);
  });

  test("is rejected when it was never stored", () => {
    expect(consumeChallenge(database, "never-issued", "enroll", ISSUED)).toBe(
      false,
    );
  });

  test("is rejected when it was stored for another purpose, and deleted", () => {
    storeChallenge(database, "challenge-one", "enroll", ISSUED);

    expect(
      consumeChallenge(
        database,
        "challenge-one",
        "sign_in",
        FOUR_MINUTES_LATER,
      ),
    ).toBe(false);
    expect(storedChallenges()).toEqual([]);
  });

  test.each(["enroll", "add_device", "sign_in"] as const)(
    "stored for %s is accepted once for that purpose",
    (purpose) => {
      storeChallenge(database, "challenge-one", purpose, ISSUED);

      expect(
        consumeChallenge(
          database,
          "challenge-one",
          purpose,
          FOUR_MINUTES_LATER,
        ),
      ).toBe(true);
      expect(
        consumeChallenge(
          database,
          "challenge-one",
          purpose,
          FOUR_MINUTES_LATER,
        ),
      ).toBe(false);
    },
  );

  test("stored for add_device is rejected when checked for enroll", () => {
    storeChallenge(database, "challenge-one", "add_device", ISSUED);

    expect(
      consumeChallenge(database, "challenge-one", "enroll", FOUR_MINUTES_LATER),
    ).toBe(false);
  });

  test("expired challenges are deleted when a new one is stored", () => {
    storeChallenge(database, "old-challenge", "enroll", ISSUED);
    storeChallenge(database, "fresh-challenge", "enroll", FOUR_MINUTES_LATER);
    expect(storedChallenges()).toHaveLength(2);

    storeChallenge(database, "newest-challenge", "enroll", FIVE_MINUTES_LATER);
    expect(
      storedChallenges().map((row) => (row as { challenge: string }).challenge),
    ).toEqual(["fresh-challenge", "newest-challenge"]);
  });
});
