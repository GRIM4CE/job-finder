import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  changeSavedJobStatus,
  countJobsByView,
  listSavedJobs,
} from "../saved-job-queries.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { insertScore } from "../score-queries.ts";
import {
  addPosting,
  LATER,
  SAVED_AT,
  saveNew,
  setStatus,
  VIEWED_AT,
} from "./saved-job-state.ts";

// More than any test saves.
const LIMIT = 10;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("countJobsByView", () => {
  test("counts the unsaved postings as new, each status as its view and the three end statuses as closed", () => {
    addPosting(database, "unsaved-1");
    addPosting(database, "unsaved-2");
    const statuses = [
      "saved",
      "saved",
      "reviewing",
      "applied",
      "applied",
      "applied",
      "interviewing",
      "offer",
      "accepted",
      "rejected",
      "rejected",
      "withdrawn",
    ];
    statuses.forEach((status, index) => {
      setStatus(database, saveNew(database, `job-${String(index)}`).id, status);
    });

    expect(countJobsByView(database, VIEWED_AT)).toEqual({
      new: 2,
      unverified: 0,
      saved: 2,
      reviewing: 1,
      applied: 3,
      interviewing: 1,
      offer: 1,
      closed: 4,
      low: 0,
    });
  });

  test("counts nothing in an empty database", () => {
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
});

describe("listSavedJobs", () => {
  test("returns the jobs of one view with their posting's columns and status_event_at, the latest to reach the view first and then the highest id first", () => {
    const older = saveNew(database, "older", "2026-12-08T10:00:00.000Z");
    const sameTimeFirst = saveNew(
      database,
      "same-1",
      "2026-12-09T10:00:00.000Z",
    );
    const sameTimeSecond = saveNew(
      database,
      "same-2",
      "2026-12-09T10:00:00.000Z",
    );
    const newest = saveNew(database, "newest", "2026-12-10T10:00:00.000Z");
    setStatus(database, saveNew(database, "other-view").id, "reviewing");

    const jobs = listSavedJobs(database, "saved", { limit: LIMIT });

    expect(jobs.map((job) => job.id)).toEqual([
      newest.id,
      sameTimeSecond.id,
      sameTimeFirst.id,
      older.id,
    ]);
    expect(jobs[0]).toEqual({
      ...newest,
      title: "Title newest",
      company: "Northwind Labs",
      location: "Remote",
      url: "https://jobs.example.com/newest",
      link_board: null,
      status_event_at: "2026-12-10T10:00:00.000Z",
      applied_at: null,
      first_seen_at: SAVED_AT,
      posted_at: null,
      industry: null,
      is_agency: 0,
      can_do: null,
      want_it: null,
      worth_applying: null,
      summary: null,
      company_label: null,
      resume_state: null,
      resume_error: null,
      has_built_resume: 0,
    });
  });

  test("returns the at of the status event with the highest id, whatever its at", () => {
    const saved = saveNew(database, "a");
    const threeDaysAgo = "2026-12-07T12:00:00.000Z";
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
      status: "saved",
      at: threeDaysAgo,
      recordedAt: LATER,
    });

    const [job] = listSavedJobs(database, "saved", { limit: LIMIT });

    expect(job?.status_event_at).toBe(threeDaysAgo);
  });

  test("keeps the date a job was applied to, the latest one, in every later status", () => {
    const saved = saveNew(database, "a");
    const moves = [
      ["applied", "2026-12-11T09:00:00.000Z"],
      ["reviewing", "2026-12-12T09:00:00.000Z"],
      ["applied", "2026-12-13T09:00:00.000Z"],
      ["interviewing", "2026-12-14T09:00:00.000Z"],
    ] as const;
    for (const [status, at] of moves) {
      changeSavedJobStatus(database, {
        savedJobId: saved.id,
        postingId: saved.posting_id,
        status,
        at,
        recordedAt: at,
      });
    }

    expect(
      listSavedJobs(database, "interviewing", { limit: LIMIT }),
    ).toMatchObject([
      {
        applied_at: "2026-12-13T09:00:00.000Z",
        status_event_at: "2026-12-14T09:00:00.000Z",
      },
    ]);
  });

  test("sorts by score, the highest first, then the unscored, each by the date they reached the view", () => {
    const profileId = insertProfileVersion(database, {
      body: "Builds web products.",
      minimumSalaryCents: undefined,
      createdAt: SAVED_AT,
    }).id;
    const scores = [undefined, 70, 95, 70, undefined];
    const ids = scores.map((worthApplying, index) => {
      const saved = saveNew(
        database,
        `k${String(index)}`,
        `2026-12-0${String(index + 1)}T09:00:00.000Z`,
      );
      if (worthApplying !== undefined) {
        insertScore(database, {
          postingId: saved.posting_id,
          profileVersionId: profileId,
          canDo: 10,
          wantIt: 10,
          worthApplying,
          reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
          basis: "full_description",
          model: "claude-opus-5-5",
          createdAt: SAVED_AT,
        });
      }
      return saved.id;
    });

    const listed = listSavedJobs(database, "saved", {
      limit: LIMIT,
      sort: "score",
    });

    expect(listed.map((job) => job.id)).toEqual(
      [2, 3, 1, 4, 0].map((index) => ids[index]),
    );
  });

  test("lists the three end statuses together under closed", () => {
    const accepted = saveNew(database, "a");
    const rejected = saveNew(database, "b");
    const withdrawn = saveNew(database, "c");
    const stillSaved = saveNew(database, "d");
    setStatus(database, accepted.id, "accepted");
    setStatus(database, rejected.id, "rejected");
    setStatus(database, withdrawn.id, "withdrawn");

    const ids = listSavedJobs(database, "closed", { limit: LIMIT }).map(
      (job) => job.id,
    );

    expect(ids.toSorted()).toEqual([accepted.id, rejected.id, withdrawn.id]);
    expect(ids).not.toContain(stillSaved.id);
  });

  test("lists at most the limit it is given, the newest first", () => {
    const limit = 2;
    const ids = [1, 2, 3].map(
      (index) => saveNew(database, `k${String(index)}`).id,
    );

    const listed = listSavedJobs(database, "saved", { limit });

    expect(listed.map((job) => job.id)).toEqual([ids[2], ids[1]]);
  });

  test("skipping 20 of 25 jobs returns the 5 after the first 20, keeping the view's order", () => {
    const skipped = 20;
    const ids = Array.from(
      { length: 25 },
      (_unused, index) => saveNew(database, `k${String(index)}`).id,
    );

    const listed = listSavedJobs(database, "saved", {
      limit: LIMIT,
      offset: skipped,
    });

    expect(listed.map((job) => job.id)).toEqual(ids.slice(0, 5).toReversed());
  });
});
