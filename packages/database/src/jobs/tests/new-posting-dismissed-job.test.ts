import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { countFeedPostings } from "../posting-queries.ts";
import {
  changeSavedJobStatus,
  countJobsByView,
  insertDismissedJob,
  insertSavedJob,
  isPostingDismissed,
} from "../saved-job-queries.ts";
import {
  addPosting,
  LATER,
  rowsOf,
  SAVED_AT,
  saveNew,
  VIEWED_AT,
} from "./saved-job-state.ts";

const UNKNOWN_POSTING_ID = 9999;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("insertDismissedJob", () => {
  test("writes one dismissed saved job with the origin app and no closed_from, and one event from nothing to dismissed", () => {
    const posting = addPosting(database, "a");

    const dismissed = insertDismissedJob(database, posting.id, SAVED_AT);

    expect(dismissed).toEqual({
      id: 1,
      posting_id: posting.id,
      status: "dismissed",
      closed_from: null,
      origin: "app",
      saved_at: SAVED_AT,
      updated_at: SAVED_AT,
      never_show_at: null,
    });
    expect(rowsOf(database, "saved_job")).toEqual([dismissed]);
    expect(rowsOf(database, "status_event")).toEqual([
      {
        id: 1,
        saved_job_id: 1,
        from_status: null,
        to_status: "dismissed",
        at: SAVED_AT,
        recorded_at: SAVED_AT,
        note: null,
      },
    ]);
  });

  test("takes the posting out of New and out of every count", () => {
    const posting = addPosting(database, "a");
    addPosting(database, "b");

    insertDismissedJob(database, posting.id, SAVED_AT);

    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(1);
    expect(countJobsByView(database, VIEWED_AT)).toMatchObject({
      new: 1,
      saved: 0,
    });
  });

  test("writes nothing for a saved posting", () => {
    const saved = saveNew(database, "a");
    const before = rowsOf(database, "status_event");

    expect(insertDismissedJob(database, saved.posting_id, LATER)).toBe(
      undefined,
    );

    expect(rowsOf(database, "saved_job")).toEqual([saved]);
    expect(rowsOf(database, "status_event")).toEqual(before);
  });

  test("writes nothing for a posting that is already dismissed", () => {
    const posting = addPosting(database, "a");
    insertDismissedJob(database, posting.id, SAVED_AT);
    const jobs = rowsOf(database, "saved_job");
    const events = rowsOf(database, "status_event");

    expect(insertDismissedJob(database, posting.id, LATER)).toBe(undefined);

    expect(rowsOf(database, "saved_job")).toEqual(jobs);
    expect(rowsOf(database, "status_event")).toEqual(events);
  });

  test("writes nothing for a posting that does not exist", () => {
    expect(insertDismissedJob(database, UNKNOWN_POSTING_ID, SAVED_AT)).toBe(
      undefined,
    );

    expect(rowsOf(database, "saved_job")).toEqual([]);
    expect(rowsOf(database, "status_event")).toEqual([]);
  });

  test("leaves a dismissed posting out of a later save", () => {
    const posting = addPosting(database, "a");
    insertDismissedJob(database, posting.id, SAVED_AT);

    expect(insertSavedJob(database, posting.id, LATER)).toBe(undefined);

    expect(rowsOf(database, "saved_job")).toHaveLength(1);
  });
});

describe("isPostingDismissed", () => {
  test("is true for a posting dismissed from New and for one dismissed from its job page", () => {
    const fromNew = addPosting(database, "a");
    insertDismissedJob(database, fromNew.id, SAVED_AT);
    const saved = saveNew(database, "b");
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "dismissed",
      at: LATER,
      recordedAt: LATER,
    });

    expect(isPostingDismissed(database, fromNew.id)).toBe(true);
    expect(isPostingDismissed(database, saved.posting_id)).toBe(true);
  });

  test("is false for a new, a saved and an unknown posting", () => {
    const fresh = addPosting(database, "a");
    const saved = saveNew(database, "b");

    expect(isPostingDismissed(database, fresh.id)).toBe(false);
    expect(isPostingDismissed(database, saved.posting_id)).toBe(false);
    expect(isPostingDismissed(database, UNKNOWN_POSTING_ID)).toBe(false);
  });
});
