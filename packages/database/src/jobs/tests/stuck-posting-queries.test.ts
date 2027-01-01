import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { queueTask, type TaskRow } from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  countListingFetch,
  findListing,
  insertWaitingListing,
  recordListingError,
  saveListingRead,
} from "../listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import { insertSavedJob } from "../saved-job-queries.ts";
import { queueStuckPostings } from "../stuck-posting-queries.ts";
import { SAVED_AT, setStatus } from "./saved-job-state.ts";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const LATER = "2026-12-12T18:00:00.000Z";
const READ_TRIES = 2;

type OpenState = "queued for later" | "running";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addPostingRow(key: string): number {
  return insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  }).id;
}

function addWaiting(key: string): number {
  const postingId = addPostingRow(key);
  insertWaitingListing(database, postingId, SAVED_AT);
  return postingId;
}

function addRead(key: string): number {
  const postingId = addWaiting(key);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: undefined,
      industry: undefined,
      postedAt: undefined,
    },
    SAVED_AT,
  );
  return postingId;
}

function tasksOf(kind: string): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id")
    .all(kind) as TaskRow[];
}

function endTasks(kind: string): void {
  database
    .prepare(
      `UPDATE task SET status = 'failed', finished_at = ?, last_error = 'Boom.'
        WHERE kind = ?`,
    )
    .run(SAVED_AT, kind);
}

function reopenTask(kind: string, state: OpenState): void {
  const statement =
    state === "running"
      ? "UPDATE task SET status = 'running', attempts = 1, locked_until = ? WHERE kind = ?"
      : "UPDATE task SET status = 'queued', run_after = ? WHERE kind = ?";
  database.prepare(statement).run(LATER, kind);
}

describe("queueStuckPostings, a posting with no listing", () => {
  test("adds a waiting listing and queues a read due at once", () => {
    const postingId = addPostingRow("a");

    expect(queueStuckPostings(database, NOW)).toBe(1);

    expect(findListing(database, postingId)).toMatchObject({
      read_status: "waiting",
      attempts: 0,
    });
    expect(tasksOf("read_listing")).toMatchObject([
      {
        status: "queued",
        attempts: 0,
        payload: JSON.stringify({ postingId }),
        run_after: NOW.toISOString(),
      },
    ]);
  });
});

describe("queueStuckPostings, a posting with a waiting listing", () => {
  test("queues a read when it has no task, or only ended ones, without resetting its tries", () => {
    const postingId = addWaiting("a");
    database
      .prepare("UPDATE listing SET attempts = ? WHERE posting_id = ?")
      .run(READ_TRIES, postingId);
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, last_error, created_at, finished_at)
         VALUES ('read_listing', ?, 'failed', 3, ?, 'Old.', ?, ?)`,
      )
      .run(JSON.stringify({ postingId }), SAVED_AT, SAVED_AT, SAVED_AT);

    expect(queueStuckPostings(database, NOW)).toBe(1);

    expect(findListing(database, postingId)?.attempts).toBe(READ_TRIES);
    expect(tasksOf("read_listing")).toMatchObject([
      { status: "failed", last_error: "Old." },
      { status: "queued", attempts: 0, run_after: NOW.toISOString() },
    ]);
  });

  test.each<OpenState>(["queued for later", "running"])(
    "queues nothing when its read is %s",
    (state) => {
      addWaiting("a");
      queueStuckPostings(database, NOW);
      reopenTask("read_listing", state);
      const before = tasksOf("read_listing");

      expect(queueStuckPostings(database, NOW)).toBe(0);

      expect(tasksOf("read_listing")).toEqual(before);
    },
  );

  test("queues a read for one posting and not for another that has one open", () => {
    addWaiting("a");
    const other = addWaiting("b");
    queueStuckPostings(database, NOW);
    database
      .prepare("DELETE FROM task WHERE payload <> ?")
      .run(JSON.stringify({ postingId: other }));

    expect(queueStuckPostings(database, NOW)).toBe(1);

    expect(tasksOf("read_listing")).toHaveLength(2);
  });
});

function readPayloads(): string[] {
  return tasksOf("read_listing").map((task) => task.payload);
}

describe("queueStuckPostings, with a look-up task on companies' boards", () => {
  function queueLookup(state: OpenState): void {
    queueTask(database, "find_on_company_boards", {}, NOW, NOW);
    reopenTask("find_on_company_boards", state);
  }

  test.each<OpenState>(["queued for later", "running"])(
    "leaves a listing with no try and no error to one %s, and queues the others",
    (state) => {
      addWaiting("untried");
      const failed = addWaiting("failed");
      recordListingError(database, failed, "Boom.");
      const tried = addWaiting("tried");
      countListingFetch(database, tried);
      queueLookup(state);

      expect(queueStuckPostings(database, NOW)).toBe(2);

      expect(readPayloads()).toEqual(
        [failed, tried].map((postingId) => JSON.stringify({ postingId })),
      );
    },
  );

  test("queues the read of an untried listing once the look-up has ended", () => {
    const postingId = addWaiting("untried");
    queueLookup("running");
    endTasks("find_on_company_boards");

    expect(queueStuckPostings(database, NOW)).toBe(1);

    expect(readPayloads()).toEqual([JSON.stringify({ postingId })]);
  });
});

describe("queueStuckPostings, a posting with a read listing", () => {
  test("queues a filter when it has no verdict and no open filter task", () => {
    const postingId = addRead("a");
    endTasks("filter_posting");

    expect(queueStuckPostings(database, NOW)).toBe(1);

    expect(tasksOf("filter_posting")).toMatchObject([
      { status: "failed" },
      {
        status: "queued",
        attempts: 0,
        payload: JSON.stringify({ postingId }),
        run_after: NOW.toISOString(),
      },
    ]);
    expect(tasksOf("read_listing")).toEqual([]);
  });

  test.each<OpenState>(["queued for later", "running"])(
    "queues nothing when its filter is %s",
    (state) => {
      addRead("a");
      reopenTask("filter_posting", state);
      const before = tasksOf("filter_posting");

      expect(queueStuckPostings(database, NOW)).toBe(0);

      expect(tasksOf("filter_posting")).toEqual(before);
    },
  );

  test("queues nothing when it has any verdict, a filtered one included", () => {
    const postingId = addRead("a");
    endTasks("filter_posting");
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule: "closed",
      outcome: "filtered",
      reason: "Closed.",
      createdAt: SAVED_AT,
    });

    expect(queueStuckPostings(database, NOW)).toBe(0);

    expect(tasksOf("filter_posting")).toHaveLength(1);
  });
});

describe("queueStuckPostings, other postings", () => {
  test("leaves a missing listing as it is", () => {
    const postingId = addWaiting("a");
    database
      .prepare(
        "UPDATE listing SET read_status = 'missing' WHERE posting_id = ?",
      )
      .run(postingId);
    database.prepare("DELETE FROM task").run();

    expect(queueStuckPostings(database, NOW)).toBe(0);
  });

  test("leaves a saved job and a dismissed job alone, with a waiting listing or none", () => {
    for (const key of ["saved-waiting", "saved-none", "dismissed-waiting"]) {
      const postingId =
        key === "saved-none" ? addPostingRow(key) : addWaiting(key);
      const saved = insertSavedJob(database, postingId, SAVED_AT);
      if (key.startsWith("dismissed") && saved !== undefined) {
        setStatus(database, saved.id, "dismissed");
      }
    }
    database.prepare("DELETE FROM task").run();

    expect(queueStuckPostings(database, NOW)).toBe(0);

    expect(database.prepare("SELECT * FROM task").all()).toEqual([]);
    expect(database.prepare("SELECT * FROM listing").all()).toHaveLength(2);
  });
});

describe("queueStuckPostings, called again", () => {
  test("queues nothing the second time, because the first tasks are open", () => {
    addPostingRow("no-listing");
    addWaiting("waiting");
    addRead("read");
    endTasks("filter_posting");

    expect(queueStuckPostings(database, NOW)).toBe(3);
    expect(queueStuckPostings(database, NOW)).toBe(0);

    expect(tasksOf("read_listing")).toHaveLength(2);
    expect(tasksOf("filter_posting")).toHaveLength(2);
  });
});
