import { hoursBefore, minutesAfter } from "@job-finder/utilities/moments";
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
import { migrateBefore } from "./model-call-state.ts";

const [MIGRATION] = readMigrationFiles(MIGRATIONS_FOLDER)
  .map((file) => file.fileName)
  .filter((name) => name.endsWith("-queue-reads-of-older-saved-jobs.sql"));
const OLD_HOURS = 100;
const NEW_HOURS = 47;
const DESCRIPTION = "An invented job description.";

type Job = {
  // Null for a posting that was never saved.
  readonly status?: string | null;
  readonly seenHoursAgo?: number;
  readonly postedHoursAgo?: number;
  readonly readStatus?: "waiting" | "read" | "missing";
  readonly description?: string | null;
};

type QueuedTask = {
  readonly kind: string;
  readonly payload: string;
  readonly status: string;
  readonly attempts: number;
  readonly run_after: string;
  readonly created_at: string;
};

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
  migrateBefore(database, MIGRATION);
});

afterEach(() => {
  database.close();
});

// The migration measures the 48 hours from the real clock.
function hoursAgo(hours: number): string {
  return hoursBefore(new Date(), hours).toISOString();
}

function addJob({
  status = "saved",
  seenHoursAgo = OLD_HOURS,
  postedHoursAgo,
  readStatus = "read",
  description = DESCRIPTION,
}: Job = {}): number {
  const seenAt = hoursAgo(seenHoursAgo);
  const { id } = database
    .prepare(
      `INSERT INTO posting (canonical_key, title, company, first_seen_at, last_seen_at)
       VALUES ('northwind|engineer', 'Engineer', 'Northwind Labs', ?, ?)
       RETURNING id`,
    )
    .get(seenAt, seenAt) as { id: number };
  database
    .prepare(
      `INSERT INTO listing (posting_id, read_status, attempts, description, posted_at, created_at)
       VALUES (?, ?, 1, ?, ?, ?)`,
    )
    .run(
      id,
      readStatus,
      description,
      postedHoursAgo === undefined ? null : hoursAgo(postedHoursAgo),
      seenAt,
    );
  if (status !== null) {
    database
      .prepare(
        `INSERT INTO saved_job (posting_id, status, origin, saved_at, updated_at)
         VALUES (?, ?, 'app', ?, ?)`,
      )
      .run(id, status, seenAt, seenAt);
  }
  return id;
}

function addRead(postingId: number, state: string, kind: string): void {
  database
    .prepare(
      `INSERT INTO deep_read (posting_id, kind, state, model, skill_list_version, text_hash, created_at)
       VALUES (?, ?, ?, 'a-model', 1, 'a-hash', ?)`,
    )
    .run(postingId, kind, state, hoursAgo(1));
}

// A row the owner typed, or one for a link that gave no text.
function addOwnerListing(postingId: number, description: string | null): void {
  database
    .prepare(
      `INSERT INTO owner_listing (posting_id, read_status, description, text_hash, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      postingId,
      description === null ? "missing" : "typed",
      description,
      description === null ? null : "a-hash",
      hoursAgo(1),
    );
}

function addTask(postingId: number, kind: string, status: string): void {
  database
    .prepare(
      `INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
       VALUES (?, ?, ?, 1, ?, ?)`,
    )
    .run(kind, JSON.stringify({ postingId }), status, hoursAgo(1), hoursAgo(1));
}

// Runs the migration and nothing after it, and returns the tasks it added.
function queuedByMigration(): QueuedTask[] {
  const { newest } = database
    .prepare("SELECT IFNULL(max(id), 0) AS newest FROM task")
    .get() as { newest: number };
  const applied = applyMigrations(
    database,
    readMigrationFiles(MIGRATIONS_FOLDER).filter(
      (file) => file.fileName <= MIGRATION,
    ),
  );
  expect(applied).toEqual([MIGRATION]);
  return database
    .prepare(
      `SELECT kind, payload, status, attempts, run_after, created_at
         FROM task WHERE id > ? ORDER BY run_after`,
    )
    .all(newest)
    .map((row) => ({ ...row }) as QueuedTask);
}

function payloadsFor(...postingIds: number[]): string[] {
  return postingIds.map((postingId) => JSON.stringify({ postingId }));
}

describe("the migration that reads older saved jobs", () => {
  test("queues one task for each, a minute apart from the highest id down, the first a minute after it", () => {
    const saved = addJob();
    const rejected = addJob({ status: "rejected" });
    const unanswered = addJob({ status: "no_response" });

    const before = new Date().toISOString();
    const tasks = queuedByMigration();
    const after = new Date().toISOString();

    const createdAt = tasks[0].created_at;
    expect(createdAt >= before && createdAt <= after, createdAt).toBe(true);
    expect(tasks).toEqual(
      payloadsFor(unanswered, rejected, saved).map((payload, index) => ({
        kind: "deep_read_posting",
        payload,
        status: "queued",
        attempts: 0,
        run_after: minutesAfter(new Date(createdAt), index + 1).toISOString(),
        created_at: createdAt,
      })),
    );
  });

  test.each<[string, () => unknown]>([
    ["that is dismissed", () => addJob({ status: "dismissed" })],
    ["that was never saved", () => addJob({ status: null })],
    [
      "first seen under 48 hours ago",
      () => addJob({ seenHoursAgo: NEW_HOURS }),
    ],
    [
      "posted under 48 hours ago, though seen long before",
      () => addJob({ postedHoursAgo: NEW_HOURS }),
    ],
    [
      "with a done read",
      () => {
        addRead(addJob(), "done", "arrival");
      },
    ],
    [
      "with a too_short read",
      () => {
        addRead(addJob(), "too_short", "arrival");
      },
    ],
    [
      "with an over_budget read",
      () => {
        addRead(addJob(), "over_budget", "arrival");
      },
    ],
    [
      "with a failed read",
      () => {
        addRead(addJob(), "failed", "arrival");
      },
    ],
    [
      "with a save read",
      () => {
        addRead(addJob(), "failed", "save");
      },
    ],
    [
      "that the owner gave a text",
      () => {
        addOwnerListing(addJob(), "A text the owner typed.");
      },
    ],
    ["without a description", () => addJob({ description: null })],
    [
      "whose listing could not be read",
      () => addJob({ readStatus: "missing" }),
    ],
    ["whose listing is still waiting", () => addJob({ readStatus: "waiting" })],
    ...["deep_read_posting", "read_saved_posting"].flatMap((kind) =>
      ["queued", "running"].map((status): [string, () => unknown] => [
        `with a ${kind} task ${status}`,
        () => {
          addTask(addJob(), kind, status);
        },
      ]),
    ),
  ])("queues nothing for a job %s", (_name, addLeftOut) => {
    const taken = addJob();
    addLeftOut();

    const tasks = queuedByMigration();

    expect(tasks.map((task) => task.payload)).toEqual(payloadsFor(taken));
  });

  test.each<[string, () => number]>([
    ["first seen just 48 hours ago", () => addJob({ seenHoursAgo: 48 })],
    [
      "posted long ago, though seen under 48 hours ago",
      () => addJob({ seenHoursAgo: NEW_HOURS, postedHoursAgo: OLD_HOURS }),
    ],
    [
      "whose link from the owner gave no text",
      () => {
        const postingId = addJob();
        addOwnerListing(postingId, null);
        return postingId;
      },
    ],
    [
      "whose read tasks have ended",
      () => {
        const postingId = addJob();
        addTask(postingId, "deep_read_posting", "failed");
        addTask(postingId, "read_saved_posting", "done");
        return postingId;
      },
    ],
    [
      "with another kind of task open",
      () => {
        const postingId = addJob();
        addTask(postingId, "filter_posting", "queued");
        return postingId;
      },
    ],
  ])("queues a task for a job %s", (_name, addTaken) => {
    const postingId = addTaken();

    const tasks = queuedByMigration();

    expect(tasks.map((task) => task.payload)).toEqual(payloadsFor(postingId));
  });

  test("queues nothing on an empty database", () => {
    expect(queuedByMigration()).toEqual([]);
  });
});
