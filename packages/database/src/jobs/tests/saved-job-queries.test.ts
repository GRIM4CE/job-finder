import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  changeSavedJobStatus,
  insertSavedJob,
  listSavedJobs,
  listStatusEvents,
  type SavedJobStatus,
} from "../saved-job-queries.ts";
import { IN_PROGRESS_STATUSES } from "../saved-job-statuses.ts";
import {
  addPosting,
  LATER,
  rowsOf,
  SAVED_AT,
  saveNew,
  setStatus,
} from "./saved-job-state.ts";

// More than any test saves.
const LIMIT = 10;

const UNKNOWN_ID = 999;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("insertSavedJob", () => {
  test("inserts a saved job with the status saved and the origin app, and its first status event, and returns the row", () => {
    const posting = addPosting(database, "a");

    const saved = insertSavedJob(database, posting.id, SAVED_AT);

    expect(saved).toEqual({
      id: 1,
      posting_id: posting.id,
      status: "saved",
      closed_from: null,
      origin: "app",
      saved_at: SAVED_AT,
      updated_at: SAVED_AT,
      never_show_at: null,
    });
    expect(rowsOf(database, "saved_job")).toEqual([saved]);
    expect(rowsOf(database, "status_event")).toEqual([
      {
        id: 1,
        saved_job_id: 1,
        from_status: null,
        to_status: "saved",
        at: SAVED_AT,
        recorded_at: SAVED_AT,
        note: null,
      },
    ]);
  });

  test("saving the same posting twice leaves one saved job and one event, and returns undefined the second time", () => {
    const posting = addPosting(database, "a");
    const first = insertSavedJob(database, posting.id, SAVED_AT);

    const second = insertSavedJob(database, posting.id, LATER);

    expect(second).toBeUndefined();
    expect(rowsOf(database, "saved_job")).toEqual([first]);
    expect(rowsOf(database, "status_event")).toHaveLength(1);
  });

  test("saving an unknown posting id changes nothing, does not throw and returns undefined", () => {
    const unknownId = 999;

    expect(insertSavedJob(database, unknownId, SAVED_AT)).toBeUndefined();

    expect(rowsOf(database, "saved_job")).toEqual([]);
    expect(rowsOf(database, "status_event")).toEqual([]);
  });

  test("leaves no saved job behind when the event insert fails", () => {
    database.exec(
      `CREATE TRIGGER refuse_event BEFORE INSERT ON status_event
         BEGIN SELECT RAISE(ABORT, 'no events'); END`,
    );
    const posting = addPosting(database, "a");

    expect(() => insertSavedJob(database, posting.id, SAVED_AT)).toThrow(
      /no events/,
    );

    expect(rowsOf(database, "saved_job")).toEqual([]);
  });
});

const AT = "2026-12-09T08:00:00.000Z";
const RECORDED_AT = "2026-12-10T12:15:30.456Z";

function change(
  saved: { id: number; posting_id: number },
  status: SavedJobStatus,
) {
  return {
    savedJobId: saved.id,
    postingId: saved.posting_id,
    status,
    at: AT,
    recordedAt: RECORDED_AT,
  };
}

describe("changeSavedJobStatus", () => {
  test("changing saved to applied sets the status and updated_at, adds an event from saved to applied with the given at and recorded_at, and returns the job", () => {
    const saved = saveNew(database, "a");

    const changed = changeSavedJobStatus(database, change(saved, "applied"));

    expect(changed).toEqual({
      ...saved,
      status: "applied",
      updated_at: RECORDED_AT,
    });
    expect(rowsOf(database, "saved_job")).toEqual([changed]);
    expect(rowsOf(database, "status_event")).toEqual([
      expect.objectContaining({ from_status: null, to_status: "saved" }),
      {
        id: 2,
        saved_job_id: saved.id,
        from_status: "saved",
        to_status: "applied",
        at: AT,
        recorded_at: RECORDED_AT,
        note: null,
      },
    ]);
  });

  test("stores an at earlier than recordedAt, and both as given", () => {
    const saved = saveNew(database, "a");

    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "reviewing",
      at: "2026-12-01T12:00:00.000Z",
      recordedAt: "2026-12-10T09:00:00.000Z",
    });

    expect(rowsOf(database, "status_event").at(-1)).toMatchObject({
      at: "2026-12-01T12:00:00.000Z",
      recorded_at: "2026-12-10T09:00:00.000Z",
    });
  });

  test("changing offer back to reviewing is accepted", () => {
    const saved = saveNew(database, "a");
    setStatus(database, saved.id, "offer");

    const changed = changeSavedJobStatus(database, change(saved, "reviewing"));

    expect(changed?.status).toBe("reviewing");
    expect(rowsOf(database, "status_event").at(-1)).toMatchObject({
      from_status: "offer",
      to_status: "reviewing",
    });
  });

  test("a change to the current status returns undefined and changes no row", () => {
    const saved = saveNew(database, "a");

    expect(
      changeSavedJobStatus(database, change(saved, "saved")),
    ).toBeUndefined();

    expect(rowsOf(database, "saved_job")).toEqual([saved]);
    expect(rowsOf(database, "status_event")).toHaveLength(1);
  });

  test("a change for an unknown saved job id returns undefined and writes nothing", () => {
    const unknownId = 999;
    const saved = saveNew(database, "a");
    const before = rowsOf(database, "saved_job");

    expect(
      changeSavedJobStatus(
        database,
        change({ ...saved, id: unknownId }, "applied"),
      ),
    ).toBeUndefined();

    expect(rowsOf(database, "saved_job")).toEqual(before);
    expect(rowsOf(database, "status_event")).toHaveLength(1);
  });

  test("after three changes the job has four events in id order, each from_status equal to the previous to_status", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, change(saved, "reviewing"));
    changeSavedJobStatus(database, change(saved, "offer"));
    changeSavedJobStatus(database, change(saved, "saved"));

    const events = database
      .prepare("SELECT * FROM status_event ORDER BY id")
      .all() as { from_status: string | null; to_status: string }[];

    expect(events).toHaveLength(4);
    expect(events[0]?.from_status).toBeNull();
    events.slice(1).forEach((event, index) => {
      expect(event.from_status).toBe(events[index]?.to_status);
    });
    expect(events.map((event) => event.to_status)).toEqual([
      "saved",
      "reviewing",
      "offer",
      "saved",
    ]);
  });

  test("closing an applied job as rejected sets the status, sets closed_from to applied and inserts an event from applied to rejected", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, change(saved, "applied"));

    const closed = changeSavedJobStatus(database, change(saved, "rejected"));

    expect(closed).toEqual({
      ...saved,
      status: "rejected",
      closed_from: "applied",
      updated_at: RECORDED_AT,
    });
    expect(rowsOf(database, "saved_job")).toEqual([closed]);
    expect(rowsOf(database, "status_event")).toHaveLength(3);
    expect(rowsOf(database, "status_event").at(-1)).toEqual({
      id: 3,
      saved_job_id: saved.id,
      from_status: "applied",
      to_status: "rejected",
      at: AT,
      recorded_at: RECORDED_AT,
      note: null,
    });
  });

  test("reopening a rejected job to interviewing sets the status, sets closed_from to NULL and inserts an event from rejected to interviewing", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, change(saved, "applied"));
    changeSavedJobStatus(database, change(saved, "rejected"));

    const reopened = changeSavedJobStatus(
      database,
      change(saved, "interviewing"),
    );

    expect(reopened).toMatchObject({
      status: "interviewing",
      closed_from: null,
    });
    expect(rowsOf(database, "saved_job")).toEqual([reopened]);
    expect(rowsOf(database, "status_event")).toHaveLength(4);
    expect(rowsOf(database, "status_event").at(-1)).toMatchObject({
      from_status: "rejected",
      to_status: "interviewing",
    });
  });

  test("moving a rejected job that closed from applied to withdrawn keeps closed_from as applied", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, change(saved, "applied"));
    changeSavedJobStatus(database, change(saved, "rejected"));

    const moved = changeSavedJobStatus(database, change(saved, "withdrawn"));

    expect(moved).toMatchObject({
      status: "withdrawn",
      closed_from: "applied",
    });
    expect(rowsOf(database, "status_event").at(-1)).toMatchObject({
      from_status: "rejected",
      to_status: "withdrawn",
    });
  });

  test("a move between in-progress statuses leaves closed_from NULL", () => {
    const saved = saveNew(database, "a");

    const moved = changeSavedJobStatus(database, change(saved, "offer"));

    expect(moved?.closed_from).toBeNull();
  });

  test("closing from each in-progress status records that status as closed_from", () => {
    IN_PROGRESS_STATUSES.forEach((status, index) => {
      const saved = saveNew(database, `job-${String(index)}`);
      changeSavedJobStatus(database, change(saved, status));

      const closed = changeSavedJobStatus(database, change(saved, "accepted"));

      expect(closed?.closed_from).toBe(status);
    });
  });

  test("a move to the current end status returns undefined and changes no row", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, change(saved, "rejected"));
    const jobsBefore = rowsOf(database, "saved_job");
    const eventsBefore = rowsOf(database, "status_event");

    expect(
      changeSavedJobStatus(database, change(saved, "rejected")),
    ).toBeUndefined();

    expect(rowsOf(database, "saved_job")).toEqual(jobsBefore);
    expect(rowsOf(database, "status_event")).toEqual(eventsBefore);
  });

  test("leaves the status unchanged when the event insert fails", () => {
    const saved = saveNew(database, "a");
    database.exec(
      `CREATE TRIGGER refuse_event BEFORE INSERT ON status_event
         BEGIN SELECT RAISE(ABORT, 'no events'); END`,
    );

    expect(() =>
      changeSavedJobStatus(database, change(saved, "applied")),
    ).toThrow(/no events/);

    expect(rowsOf(database, "saved_job")).toEqual([saved]);
  });
});

describe("listSavedJobs for the closed view", () => {
  test("returns a closed job with its status, its closed_from and the at of its last event as status_event_at", () => {
    const saved = saveNew(database, "a");
    changeSavedJobStatus(database, change(saved, "applied"));
    const closedAt = "2026-12-05T10:00:00.000Z";
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "rejected",
      at: closedAt,
      recordedAt: RECORDED_AT,
    });

    const [job] = listSavedJobs(database, "closed", { limit: LIMIT });

    expect(job).toMatchObject({
      id: saved.id,
      status: "rejected",
      closed_from: "applied",
      status_event_at: closedAt,
    });
  });
});

describe("listStatusEvents", () => {
  test("lists the moves of one job, the newest first", () => {
    const saved = saveNew(database, "a");
    const other = saveNew(database, "b");
    changeSavedJobStatus(database, change(saved, "applied"));
    changeSavedJobStatus(database, change(other, "reviewing"));
    changeSavedJobStatus(database, change(saved, "offer"));

    const events = listStatusEvents(database, saved.id);

    expect(events.map((event) => [event.from_status, event.to_status])).toEqual(
      [
        ["applied", "offer"],
        ["saved", "applied"],
        [null, "saved"],
      ],
    );
  });

  test("returns an empty list for an unknown job", () => {
    expect(listStatusEvents(database, UNKNOWN_ID)).toEqual([]);
  });
});
