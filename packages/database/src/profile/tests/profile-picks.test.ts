import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { picksOf, type ProfilePicks } from "../profile-picks.ts";
import {
  findLatestProfileVersion,
  insertProfileVersion,
} from "../profile-version-queries.ts";

const SAVED_AT = "2026-12-09T21:40:26.000Z";

const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend", "Design systems"],
  rolesRuledOut: ["Mostly backend"],
  industriesPreferred: ["Education"],
  industriesRuledOut: [],
  technologiesWanted: ["TypeScript", "React"],
  technologiesRuledOut: ["C#"],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function savedVersion(picks: ProfilePicks | undefined) {
  insertProfileVersion(database, {
    body: "Ten years of web products.",
    minimumSalaryCents: undefined,
    picks,
    createdAt: SAVED_AT,
  });
  const version = findLatestProfileVersion(database);
  if (version === undefined) {
    throw new Error("No version was saved.");
  }
  return version;
}

describe("picksOf", () => {
  test("gives undefined for a version with no picks", () => {
    const version = savedVersion(undefined);

    expect(version.picks).toBeNull();
    expect(picksOf(version)).toBeUndefined();
  });

  test("gives the lists of a version that has them, each in its order", () => {
    expect(picksOf(savedVersion(PICKS))).toEqual(PICKS);
  });

  test("gives the level, the office days and the salary looked for of a version that has them", () => {
    const picks: ProfilePicks = {
      ...PICKS,
      levelsWanted: ["Senior", "Staff"],
      mostOfficeDays: 0,
      targetSalaryCents: 14_000_000,
    };

    expect(picksOf(savedVersion(picks))).toStrictEqual(picks);
  });
});
