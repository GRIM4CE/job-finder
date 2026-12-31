import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import { MIGRATIONS_FOLDER, readMigrationFiles } from "../migration-runner.ts";
import { migrateBefore, migrateFully } from "./model-call-state.ts";

const [MIGRATION] = readMigrationFiles(MIGRATIONS_FOLDER)
  .map((file) => file.fileName)
  .filter((name) => name.endsWith("-add-profile-picks.sql"));

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
  migrateBefore(database, MIGRATION);
});

afterEach(() => {
  database.close();
});

function versions() {
  return database.prepare("SELECT * FROM profile_version ORDER BY id").all();
}

describe("the profile picks migration", () => {
  test("keeps every version there is, with no picks", () => {
    database.exec(`
      INSERT INTO profile_version
        (body, minimum_salary_cents, home_city, home_country, created_at)
      VALUES
        ('The first text.', 15000000, 'Springfield', 'United States',
         '2026-12-09T08:00:00.000Z'),
        ('The second text.', NULL, NULL, NULL, '2026-12-10T08:00:00.000Z')
    `);
    const before = versions();

    migrateFully(database);

    expect(before).toHaveLength(2);
    expect(versions()).toEqual(
      before.map((version) => ({ ...version, picks: null })),
    );
  });
});
