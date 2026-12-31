import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import {
  addCalledPosting,
  migrateBefore,
  migrateFully,
} from "./model-call-state.ts";

const SUBJECT_MIGRATION = "0043-add-owner-note-subject.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

// A built resume with one note, as the app wrote one before the migration.
function addNotedResume(): void {
  addCalledPosting(database);
  database.exec(`
    INSERT INTO saved_job (posting_id, status, origin, saved_at, updated_at)
      VALUES (1, 'saved', 'app', '${AT}', '${AT}');
    INSERT INTO bank_version (file_version, file_modified_at, pulled_at, body)
      VALUES ('1.0.0', '${AT}', '${AT}', '{}');
    INSERT INTO resume (saved_job_id, bank_version_id, state, created_at)
      VALUES (1, 1, 'built', '${AT}');
    INSERT INTO owner_note (resume_id, note, created_at)
      VALUES (1, 'Looks light.', '${AT}');
  `);
}

describe("the note subject migration", () => {
  test("takes a note written before it to be about the whole resume", () => {
    migrateBefore(database, SUBJECT_MIGRATION);
    addNotedResume();

    migrateFully(database);

    expect({ ...database.prepare("SELECT * FROM owner_note").get() }).toEqual({
      id: 1,
      resume_id: 1,
      note: "Looks light.",
      created_at: AT,
      about: "resume",
      bank_bullet_id: null,
      archive_id: null,
    });
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() =>
      database.exec("UPDATE owner_note SET about = 'keyword'"),
    ).toThrow(/CHECK/);
  });
});
