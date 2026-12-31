import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
  readMigrationFiles,
} from "../migration-runner.ts";

const HASH_MIGRATION = "0026-drop-bank-version-content-hash.sql";

let database: Database;

function filesThrough(isDropIncluded: boolean) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isDropIncluded
      ? file.fileName <= HASH_MIGRATION
      : file.fileName < HASH_MIGRATION,
  );
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the content hash migration", () => {
  test("drops content_hash and keeps every copy, two of one version included", () => {
    applyMigrations(database, filesThrough(false));
    database.exec(`
      INSERT INTO bank_version
          (id, file_version, file_modified_at, content_hash, pulled_at, body)
        VALUES
          (1, '1.0.0', '2026-11-02', 'hash-a', '2026-12-01T09:00:00.000Z', 'A'),
          (2, '1.0.0', '2026-11-03', 'hash-b', '2026-12-02T10:00:00.000Z', 'B');
    `);

    expect(applyMigrations(database, filesThrough(true))).toEqual([
      HASH_MIGRATION,
    ]);

    expect(
      database.prepare("SELECT * FROM bank_version ORDER BY id").all(),
    ).toEqual([
      {
        id: 1,
        file_version: "1.0.0",
        file_modified_at: "2026-11-02",
        pulled_at: "2026-12-01T09:00:00.000Z",
        body: "A",
      },
      {
        id: 2,
        file_version: "1.0.0",
        file_modified_at: "2026-11-03",
        pulled_at: "2026-12-02T10:00:00.000Z",
        body: "B",
      },
    ]);
    const columns = database
      .prepare("SELECT name FROM pragma_table_info('bank_version')")
      .all()
      .map((column) => column.name);
    expect(columns).toEqual([
      "id",
      "file_version",
      "file_modified_at",
      "pulled_at",
      "body",
    ]);
  });
});
