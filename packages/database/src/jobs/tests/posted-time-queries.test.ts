import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  queueMissingPostedTimes,
  READ_POSTED_TIME_TASK_KIND,
} from "../posted-time-queries.ts";
import { addPosting, saveNew, setStatus } from "./saved-job-state.ts";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const ONE_HOUR_AGO = "2026-12-20T11:00:00.000Z";
const THREE_DAYS_AGO = "2026-12-17T12:00:00.000Z";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function setListing(
  postingId: number,
  values: {
    readonly reader?: string;
    readonly postedAt?: string;
    readonly seenAt?: string;
    readonly readStatus?: string;
  } = {},
): number {
  database
    .prepare("UPDATE posting SET first_seen_at = ? WHERE id = ?")
    .run(values.seenAt ?? ONE_HOUR_AGO, postingId);
  database
    .prepare(
      `UPDATE listing SET reader = ?, posted_at = ?, read_status = ?
        WHERE posting_id = ?`,
    )
    .run(
      values.reader ?? "linkedin",
      values.postedAt ?? null,
      values.readStatus ?? "read",
      postingId,
    );
  return postingId;
}

function queuedPostingIds(): unknown[] {
  const tasks = database
    .prepare("SELECT payload FROM task WHERE kind = ? ORDER BY id")
    .all(READ_POSTED_TIME_TASK_KIND) as { payload: string }[];
  return tasks.map(
    ({ payload }) => (JSON.parse(payload) as { postingId: unknown }).postingId,
  );
}

describe("queueMissingPostedTimes", () => {
  test("queues the current postings and the saved jobs that were read with no posted time", () => {
    const current = setListing(addPosting(database, "current").id);
    const saved = saveNew(database, "saved");
    setListing(saved.posting_id, { seenAt: THREE_DAYS_AGO });

    expect(queueMissingPostedTimes(database, NOW)).toBe(2);
    expect(queuedPostingIds()).toEqual([current, saved.posting_id]);
  });

  test("leaves out an old posting, a dismissed job, one with a time, one Claude read and one not read", () => {
    setListing(addPosting(database, "old").id, { seenAt: THREE_DAYS_AGO });
    const dismissed = saveNew(database, "dismissed");
    setListing(dismissed.posting_id);
    setStatus(database, dismissed.id, "dismissed");
    setListing(addPosting(database, "dated").id, { postedAt: ONE_HOUR_AGO });
    setListing(addPosting(database, "claude").id, { reader: "claude" });
    setListing(addPosting(database, "missing").id, { readStatus: "missing" });

    expect(queueMissingPostedTimes(database, NOW)).toBe(0);
  });

  test("queues nothing the second time, also once the task has ended", () => {
    setListing(addPosting(database, "current").id);
    queueMissingPostedTimes(database, NOW);
    expect(queueMissingPostedTimes(database, NOW)).toBe(0);

    database
      .prepare("UPDATE task SET status = 'done', finished_at = ?")
      .run(NOW.toISOString());

    expect(queueMissingPostedTimes(database, NOW)).toBe(0);
  });
});
