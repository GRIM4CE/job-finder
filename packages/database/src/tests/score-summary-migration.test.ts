import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import { findLatestScore } from "../jobs/score-queries.ts";
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
  readMigrationFiles,
} from "../migration-runner.ts";

const SUMMARY_MIGRATION = "0014-add-score-summary-and-tags.sql";
const SECTIONS_MIGRATION = "0016-add-score-summary-sections.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function filesThrough(
  isSummaryIncluded: boolean,
  migration = SUMMARY_MIGRATION,
) {
  return readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
    isSummaryIncluded ? file.fileName <= migration : file.fileName < migration,
  );
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the score summary migration", () => {
  test("adds a summary and a tech_tags column, and a score made before it reads back with neither", () => {
    applyMigrations(database, filesThrough(false));
    database.exec(`
      INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
        VALUES ('a', 'T', 'C', '${AT}', '${AT}');
      INSERT INTO profile_version (body, created_at) VALUES ('Text', '${AT}');
      INSERT INTO score (posting_id, profile_version_id, can_do, want_it, worth_applying, reasons, basis, model, created_at)
        VALUES (1, 1, 91, 86, 88, '{}', 'full_description', 'claude-opus-5-5', '${AT}');
    `);

    expect(applyMigrations(database, filesThrough(true))).toEqual([
      SUMMARY_MIGRATION,
    ]);

    const columns = database
      .prepare("SELECT name, type, \"notnull\" FROM pragma_table_info('score')")
      .all() as { name: string; type: string; notnull: number }[];
    expect(columns.filter((c) => c.name === "summary")).toEqual([
      { name: "summary", type: "TEXT", notnull: 0 },
    ]);
    expect(columns.filter((c) => c.name === "tech_tags")).toEqual([
      { name: "tech_tags", type: "TEXT", notnull: 0 },
    ]);
    expect(findLatestScore(database, 1)).toMatchObject({
      worth_applying: 88,
      summary: null,
    });
    expect(database.prepare("SELECT tech_tags FROM score").get()).toEqual({
      tech_tags: null,
    });
  });
});

describe("the score summary sections migration", () => {
  test("adds a summary_sections column, and a score made before it reads back with none", () => {
    applyMigrations(database, filesThrough(false, SECTIONS_MIGRATION));
    database.exec(`
      INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
        VALUES ('a', 'T', 'C', '${AT}', '${AT}');
      INSERT INTO profile_version (body, created_at) VALUES ('Text', '${AT}');
      INSERT INTO score (posting_id, profile_version_id, can_do, want_it, worth_applying, reasons, basis, model, created_at, summary, tech_tags)
        VALUES (1, 1, 91, 86, 88, '{}', 'full_description', 'claude-opus-5-5', '${AT}', 'Own the editor.', '["React"]');
    `);

    expect(
      applyMigrations(database, filesThrough(true, SECTIONS_MIGRATION)),
    ).toEqual([SECTIONS_MIGRATION]);

    const columns = database
      .prepare("SELECT name, type, \"notnull\" FROM pragma_table_info('score')")
      .all() as { name: string; type: string; notnull: number }[];
    expect(columns.filter((c) => c.name === "summary_sections")).toEqual([
      { name: "summary_sections", type: "TEXT", notnull: 0 },
    ]);
    expect(findLatestScore(database, 1)).toMatchObject({
      worth_applying: 88,
      summary: "Own the editor.",
      summary_sections: undefined,
    });
    expect(database.prepare("SELECT tech_tags FROM score").get()).toEqual({
      tech_tags: '["React"]',
    });
    expect(
      database.prepare("SELECT summary_sections FROM score").get(),
    ).toEqual({ summary_sections: null });
  });
});
