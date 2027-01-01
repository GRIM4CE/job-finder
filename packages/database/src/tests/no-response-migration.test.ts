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
import { allRows } from "./model-call-state.ts";

const NO_RESPONSE_MIGRATION = "0017-add-no-response-status.sql";
const AT = "2026-12-10T09:30:00.000Z";

let database: Database;

function migrateTo(isNoResponseIncluded: boolean): void {
  const files = readMigrationFiles(MIGRATIONS_FOLDER).filter(
    (file) => isNoResponseIncluded || file.fileName < NO_RESPONSE_MIGRATION,
  );
  applyMigrations(database, files);
}

type SeededJob = readonly [
  id: number,
  status: string,
  closedFrom: string | null,
  origin: string,
];
type SeededEvent = readonly [
  id: number,
  jobId: number,
  from: string | null,
  to: string,
  note: string | null,
];

// Job 1 is the one to change. 2 has another note, 3 is an app job, 4 was moved
// on, 5 was reopened and rejected again by hand. Every date differs from
// every other, so a swapped or replaced column shows.
const JOBS: readonly SeededJob[] = [
  [1, "rejected", "applied", "import"],
  [2, "rejected", "interviewing", "import"],
  [3, "rejected", "offer", "app"],
  [4, "applied", null, "import"],
  [5, "rejected", "reviewing", "import"],
  [6, "saved", null, "app"],
  [7, "withdrawn", "saved", "import"],
];
const EVENTS: readonly SeededEvent[] = [
  [1, 1, "applied", "rejected", "No response"],
  [2, 2, "applied", "rejected", "Rejected by email"],
  [3, 3, "applied", "rejected", "No response"],
  [4, 4, "applied", "rejected", "No response"],
  [5, 4, "rejected", "applied", null],
  [6, 5, "applied", "rejected", "No response"],
  [7, 5, "rejected", "applied", null],
  [8, 5, "applied", "rejected", null],
  [9, 6, null, "saved", null],
  [10, 7, "saved", "withdrawn", "Withdrew by email"],
];

function twoDigits(number: number): string {
  return String(number).padStart(2, "0");
}

function seedOldDatabase(): void {
  const insertPosting = database.prepare(
    `INSERT INTO posting (canonical_key, title, company, location, url, first_seen_at, last_seen_at)
     VALUES (?, ?, 'Northwind Labs', 'Remote', NULL, '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')`,
  );
  const insertJob = database.prepare(
    `INSERT INTO saved_job (id, posting_id, status, closed_from, origin, saved_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertEvent = database.prepare(
    `INSERT INTO status_event (id, saved_job_id, from_status, to_status, at, recorded_at, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [id, status, closedFrom, origin] of JOBS) {
    insertPosting.run(`k${String(id)}`, `Title ${String(id)}`);
    insertJob.run(
      id,
      id,
      status,
      closedFrom,
      origin,
      `2026-11-${twoDigits(id)}T08:15:00.000Z`,
      `2026-12-${twoDigits(id)}T17:45:00.000Z`,
    );
  }
  for (const [id, jobId, from, to, note] of EVENTS) {
    insertEvent.run(
      id,
      jobId,
      from,
      to,
      `2026-11-${twoDigits(id + 10)}T09:${twoDigits(id)}:00.000Z`,
      `2026-12-${twoDigits(id + 10)}T11:${twoDigits(id + 20)}:30.000Z`,
      note,
    );
  }
}

function statusesOfJobs(): Record<number, string> {
  const rows = database
    .prepare("SELECT id, status FROM saved_job ORDER BY id")
    .all() as { id: number; status: string }[];
  return Object.fromEntries(rows.map((row) => [row.id, row.status]));
}

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
});

afterEach(() => {
  database.close();
});

describe("the no response migration", () => {
  test("keeps every row whole, with its id, and changes only the corrected job and its row", () => {
    migrateTo(false);
    seedOldDatabase();
    const jobsBefore = allRows(database, "saved_job") as { id: number }[];
    const eventsBefore = allRows(database, "status_event") as { id: number }[];

    migrateTo(true);

    expect(allRows(database, "saved_job")).toEqual(
      jobsBefore.map((job) =>
        job.id === 1
          ? { ...job, status: "no_response", never_show_at: null }
          : { ...job, never_show_at: null },
      ),
    );
    expect(allRows(database, "status_event")).toEqual(
      eventsBefore.map((event) =>
        event.id === 1 ? { ...event, to_status: "no_response" } : event,
      ),
    );
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    const indexNames = (
      database.prepare("PRAGMA index_list(status_event)").all() as {
        name: string;
      }[]
    ).map((index) => index.name);
    expect(indexNames).toContain("status_event_saved_job");
    expect(() =>
      database.exec(
        `INSERT INTO saved_job (posting_id, status, origin, saved_at, updated_at)
         VALUES (1, 'saved', 'app', '${AT}', '${AT}')`,
      ),
    ).toThrow(/UNIQUE/);
    expect(() => database.exec("DELETE FROM saved_job WHERE id = 1")).toThrow(
      /FOREIGN KEY/,
    );
  });

  test("allows no_response in the status and the history, and refuses another word", () => {
    migrateTo(true);
    database.exec(`
      INSERT INTO posting (canonical_key, title, company, location, url, first_seen_at, last_seen_at)
        VALUES ('a', 'Title', 'Northwind Labs', NULL, NULL, '${AT}', '${AT}');
      INSERT INTO saved_job (id, posting_id, status, origin, saved_at, updated_at)
        VALUES (1, 1, 'no_response', 'app', '${AT}', '${AT}');
      INSERT INTO status_event (saved_job_id, from_status, to_status, at, recorded_at)
        VALUES (1, 'applied', 'no_response', '${AT}', '${AT}');
    `);

    expect(() =>
      database.exec("UPDATE saved_job SET status = 'ghosted' WHERE id = 1"),
    ).toThrow(/CHECK/);
    expect(() =>
      database.exec(
        "UPDATE saved_job SET closed_from = 'no_response' WHERE id = 1",
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      database.exec(
        `INSERT INTO status_event (saved_job_id, from_status, to_status, at, recorded_at)
         VALUES (1, 'ghosted', 'saved', '${AT}', '${AT}')`,
      ),
    ).toThrow(/CHECK/);
  });

  test("changes only an imported rejected job whose latest row has the note No response", () => {
    migrateTo(false);
    seedOldDatabase();

    migrateTo(true);

    expect(statusesOfJobs()).toEqual({
      1: "no_response",
      2: "rejected",
      3: "rejected",
      4: "applied",
      5: "rejected",
      6: "saved",
      7: "withdrawn",
    });
    const changed = database
      .prepare("SELECT id FROM status_event WHERE to_status = 'no_response'")
      .all();
    expect(changed).toEqual([{ id: 1 }]);
  });

  test("is not applied twice", () => {
    migrateTo(true);

    expect(
      applyMigrations(database, readMigrationFiles(MIGRATIONS_FOLDER)),
    ).toEqual([]);
  });
});
