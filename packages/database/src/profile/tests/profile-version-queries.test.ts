import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import * as profileVersionQueries from "../profile-version-queries.ts";
import {
  findLatestProfileVersion,
  insertProfileVersion,
  type NewProfileVersion,
} from "../profile-version-queries.ts";

const FIRST_SAVED_AT = "2026-12-09T21:40:26.000Z";
const SECOND_SAVED_AT = "2026-12-10T08:00:00.000Z";
const SALARY_CENTS = 15_000_000;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function newVersion(
  overrides: Partial<NewProfileVersion> = {},
): NewProfileVersion {
  return {
    body: "Ten years of web products.",
    minimumSalaryCents: SALARY_CENTS,
    createdAt: FIRST_SAVED_AT,
    ...overrides,
  };
}

describe("insertProfileVersion", () => {
  test("stores every column and returns the row", () => {
    expect(insertProfileVersion(database, newVersion())).toEqual({
      id: 1,
      body: "Ten years of web products.",
      minimum_salary_cents: SALARY_CENTS,
      home_city: null,
      home_country: null,
      picks: null,
      created_at: FIRST_SAVED_AT,
    });
  });

  test("stores nulls for the fields left out", () => {
    const row = insertProfileVersion(
      database,
      newVersion({
        minimumSalaryCents: undefined,
      }),
    );

    expect(row.minimum_salary_cents).toBeNull();
    expect(row.home_city).toBeNull();
    expect(row.home_country).toBeNull();
  });
});

describe("findLatestProfileVersion", () => {
  test("gives undefined on an empty table", () => {
    expect(findLatestProfileVersion(database)).toBeUndefined();
  });

  test("gives the newest version after two inserts, and both rows remain", () => {
    const first = insertProfileVersion(database, newVersion());
    const second = insertProfileVersion(
      database,
      newVersion({ body: "A newer text.", createdAt: SECOND_SAVED_AT }),
    );

    expect(findLatestProfileVersion(database)).toEqual(second);
    expect(second.id).toBeGreaterThan(first.id);
    const rows = database
      .prepare("SELECT * FROM profile_version ORDER BY id")
      .all();
    expect(rows).toEqual([first, second]);
  });
});

describe("the module", () => {
  test("exports nothing that updates or deletes a version", () => {
    expect(Object.keys(profileVersionQueries).sort()).toEqual([
      "findLatestProfileVersion",
      "insertProfileVersion",
    ]);
  });
});
