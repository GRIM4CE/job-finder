import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { countFeedPostings, listFeedPostings } from "../posting-queries.ts";
import {
  changeSavedJobStatus,
  countJobsByView,
  listSavedJobs,
} from "../saved-job-queries.ts";
import { readSavedJobStatus } from "../saved-job-statuses.ts";
import {
  addPosting,
  LATER,
  rowsOf,
  saveNew,
  VIEWED_AT,
} from "./saved-job-state.ts";

// More than any test saves.
const LIMIT = 10;
const VIEWS = [
  "saved",
  "reviewing",
  "applied",
  "interviewing",
  "offer",
  "closed",
] as const;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function dismiss(saved: { id: number; posting_id: number }) {
  return changeSavedJobStatus(database, {
    savedJobId: saved.id,
    postingId: saved.posting_id,
    status: "dismissed",
    at: LATER,
    recordedAt: LATER,
  });
}

describe("dismissing a saved job", () => {
  test("sets the status dismissed, records the status it was dismissed from as closed_from, and appends an event", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "applied",
      at: LATER,
      recordedAt: LATER,
    });

    const dismissed = dismiss(saved);

    expect(dismissed).toMatchObject({
      status: "dismissed",
      closed_from: "applied",
    });
    expect(rowsOf(database, "status_event")).toHaveLength(3);
    expect(rowsOf(database, "status_event").at(-1)).toMatchObject({
      from_status: "applied",
      to_status: "dismissed",
    });
  });

  test("dismissing a closed job keeps the status it closed from", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "reviewing",
      at: LATER,
      recordedAt: LATER,
    });
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "rejected",
      at: LATER,
      recordedAt: LATER,
    });

    expect(dismiss(saved)?.closed_from).toBe("reviewing");
  });

  test("a dismissed job is in no view's list and in no view's count", () => {
    const saved = saveNew(database, "a");
    dismiss(saved);

    for (const view of VIEWS) {
      expect(listSavedJobs(database, view, { limit: LIMIT })).toEqual([]);
    }
    expect(countJobsByView(database, VIEWED_AT)).toEqual({
      new: 0,
      unverified: 0,
      saved: 0,
      reviewing: 0,
      applied: 0,
      interviewing: 0,
      offer: 0,
      closed: 0,
      low: 0,
    });
  });

  test("a job that is dismissed leaves the others in their views and counts", () => {
    const kept = saveNew(database, "kept");
    const closed = saveNew(database, "closed");
    changeSavedJobStatus(database, {
      savedJobId: closed.id,
      postingId: closed.posting_id,
      status: "withdrawn",
      at: LATER,
      recordedAt: LATER,
    });
    dismiss(saveNew(database, "dismissed"));

    expect(
      listSavedJobs(database, "saved", { limit: LIMIT }).map((job) => job.id),
    ).toEqual([kept.id]);
    expect(
      listSavedJobs(database, "closed", { limit: LIMIT }).map((job) => job.id),
    ).toEqual([closed.id]);
    expect(countJobsByView(database, VIEWED_AT)).toMatchObject({
      saved: 1,
      closed: 1,
    });
  });

  test("its posting does not return to New", () => {
    const saved = saveNew(database, "a");
    dismiss(saved);
    addPosting(database, "other");

    expect(countFeedPostings(database, "new", VIEWED_AT)).toBe(1);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, { limit: LIMIT }).postings,
    ).toHaveLength(1);
    expect(
      listFeedPostings(database, "new", VIEWED_AT, {
        limit: LIMIT,
      }).postings.map((row) => row.id),
    ).not.toContain(saved.posting_id);
  });
});

describe("readSavedJobStatus", () => {
  test("reads dismissed as itself", () => {
    expect(readSavedJobStatus("dismissed")).toBe("dismissed");
  });
});
