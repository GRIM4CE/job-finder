import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { queueTask } from "../../mail/task-queries.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  queueScoreAfterRead,
  queueScoresForUnscoredPostings,
} from "../score-queries.ts";
import { addPosting, SAVED_AT } from "./saved-job-state.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(): void {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  });
}

function scoreTasks() {
  return database
    .prepare("SELECT payload, status FROM task WHERE kind = 'score_posting'")
    .all();
}

function setTaskStatus(status: string): void {
  database.prepare("UPDATE task SET status = ?").run(status);
}

describe("queueScoreAfterRead", () => {
  function queue(postingId: number, isBudgetIgnored = false): boolean {
    return queueScoreAfterRead(database, postingId, NOW, { isBudgetIgnored });
  }

  test("queues a score for a posting with a profile, no filtered verdict and no task", () => {
    addProfile();
    const { id } = addPosting(database, "a");

    expect(queue(id)).toBe(true);

    expect(scoreTasks()).toEqual([
      { payload: JSON.stringify({ postingId: id }), status: "queued" },
    ]);
  });

  test("puts ignoreBudget on the task when asked", () => {
    addProfile();
    const { id } = addPosting(database, "a");

    expect(queue(id, true)).toBe(true);

    expect(scoreTasks()).toEqual([
      {
        payload: JSON.stringify({ postingId: id, ignoreBudget: true }),
        status: "queued",
      },
    ]);
  });

  test("queues nothing without a profile or with a filtered verdict", () => {
    const { id } = addPosting(database, "a");
    expect(queue(id)).toBe(false);

    addProfile();
    insertFilterVerdict(database, {
      postingId: id,
      profileVersionId: undefined,
      rule: "location",
      outcome: "filtered",
      reason: "Far away.",
      createdAt: SAVED_AT,
    });

    expect(queue(id, true)).toBe(false);
    expect(scoreTasks()).toEqual([]);
  });

  test("queues nothing for a posting past its 48 hours", () => {
    addProfile();
    const { id } = addPosting(database, "a");
    database
      .prepare("UPDATE listing SET posted_at = ? WHERE posting_id = ?")
      .run("2026-12-09T12:00:00.000Z", id);

    expect(queue(id)).toBe(false);
    expect(scoreTasks()).toEqual([]);
  });

  test.each(["queued", "running", "done", "failed"])(
    "queues nothing for a posting that has a %s score task",
    (status) => {
      addProfile();
      const { id } = addPosting(database, "a");
      expect(queue(id)).toBe(true);
      setTaskStatus(status);

      expect(queue(id, true)).toBe(false);

      expect(scoreTasks()).toHaveLength(1);
    },
  );
});

describe("queueScoresForUnscoredPostings, beside the read", () => {
  function addWithReadTask(key: string, status: string): number {
    const { id } = addPosting(database, key);
    queueTask(database, "deep_read_posting", { postingId: id }, NOW, NOW);
    database
      .prepare(
        "UPDATE task SET status = ? WHERE json_extract(payload, '$.postingId') = ?",
      )
      .run(status, id);
    return id;
  }

  test("leaves out a posting whose read is queued or running, and queues one whose read has ended", () => {
    addProfile();
    addWithReadTask("queued", "queued");
    addWithReadTask("running", "running");
    const done = addWithReadTask("done", "done");
    const failed = addWithReadTask("failed", "failed");

    expect(queueScoresForUnscoredPostings(database, NOW)).toBe(2);

    expect(scoreTasks()).toMatchObject([
      { payload: JSON.stringify({ postingId: done }) },
      { payload: JSON.stringify({ postingId: failed }) },
    ]);
  });
});
