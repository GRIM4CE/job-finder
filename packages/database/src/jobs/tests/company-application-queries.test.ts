import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  listCompanyApplications,
  listEndedApplications,
} from "../company-application-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import {
  changeSavedJobStatus,
  insertSavedJob,
  type SavedJobStatus,
} from "../saved-job-queries.ts";
import { SAVED_AT, setStatus } from "./saved-job-state.ts";

const COMPANY = "Copperline Maps, Inc.";
const COMPANY_KEY = "copperline maps inc";
const APPLIED_AT = "2026-12-08T10:00:00.000Z";
const LATER_APPLIED_AT = "2026-12-09T10:00:00.000Z";
const MOVED_AT = "2026-12-11T10:00:00.000Z";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addJob(key: string, company = COMPANY): number {
  return insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company,
    location: undefined,
    url: undefined,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  }).id;
}

function saveAt(postingId: number, status: SavedJobStatus, at: string) {
  const saved = insertSavedJob(database, postingId, SAVED_AT);
  if (saved === undefined) {
    throw new Error("the posting was not saved");
  }
  if (status !== "saved") {
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId,
      status,
      at,
      recordedAt: at,
    });
  }
  return saved;
}

describe("listCompanyApplications", () => {
  test("matches the company by its key, whatever the case and punctuation of its name", () => {
    const viewed = addJob(`${COMPANY_KEY}|new role`, "copperline maps inc");
    const applied = addJob(`${COMPANY_KEY}|ui engineer`);
    saveAt(applied, "applied", APPLIED_AT);
    const other = addJob("harborlight|ui engineer", "Harborlight");
    saveAt(other, "applied", APPLIED_AT);

    expect(listCompanyApplications(database, viewed)).toEqual([
      {
        posting_id: applied,
        title: `Title ${COMPANY_KEY}|ui engineer`,
        status: "applied",
        closed_from: null,
        status_event_at: APPLIED_AT,
        applied_at: APPLIED_AT,
      },
    ]);
  });

  test("returns jobs in Applied, Interviewing and Offer only", () => {
    const viewed = addJob(`${COMPANY_KEY}|viewed`);
    const statuses: readonly SavedJobStatus[] = [
      "saved",
      "reviewing",
      "applied",
      "interviewing",
      "offer",
      "accepted",
      "rejected",
      "no_response",
      "withdrawn",
      "dismissed",
    ];
    for (const status of statuses) {
      saveAt(addJob(`${COMPANY_KEY}|${status}`), status, APPLIED_AT);
    }

    const titles = listCompanyApplications(database, viewed)
      .map((application) => application.title)
      .toSorted();

    expect(titles).toEqual([
      `Title ${COMPANY_KEY}|applied`,
      `Title ${COMPANY_KEY}|interviewing`,
      `Title ${COMPANY_KEY}|offer`,
    ]);
  });

  test("leaves out the job itself, even when it is applied to", () => {
    const own = addJob(`${COMPANY_KEY}|own`);
    saveAt(own, "applied", APPLIED_AT);

    expect(listCompanyApplications(database, own)).toEqual([]);
  });

  test("returns nothing for a posting that does not exist or has no company mate", () => {
    const alone = addJob("alone|role", "Alone");
    saveAt(addJob("someone|role", "Someone"), "applied", APPLIED_AT);

    expect(listCompanyApplications(database, alone)).toEqual([]);
    expect(listCompanyApplications(database, 999)).toEqual([]);
  });

  test("puts the latest move to Applied first, those with none last, and the newer saved job first of two alike", () => {
    const viewed = addJob(`${COMPANY_KEY}|viewed`);
    const earlier = addJob(`${COMPANY_KEY}|earlier`);
    saveAt(earlier, "applied", APPLIED_AT);
    const noMove = addJob(`${COMPANY_KEY}|no move`);
    setStatus(database, saveAt(noMove, "saved", SAVED_AT).id, "interviewing");
    const later = addJob(`${COMPANY_KEY}|later`);
    saveAt(later, "applied", LATER_APPLIED_AT);
    const olderTwin = addJob(`${COMPANY_KEY}|older twin`);
    saveAt(olderTwin, "applied", LATER_APPLIED_AT);
    const newerTwin = addJob(`${COMPANY_KEY}|newer twin`);
    saveAt(newerTwin, "applied", LATER_APPLIED_AT);

    expect(
      listCompanyApplications(database, viewed).map(
        (application) => application.posting_id,
      ),
    ).toEqual([newerTwin, olderTwin, later, earlier, noMove]);
  });

  test("gives the latest move to Applied of a job that went on, and when it reached its status", () => {
    const viewed = addJob(`${COMPANY_KEY}|viewed`);
    const applied = addJob(`${COMPANY_KEY}|applied`);
    const saved = saveAt(applied, "applied", APPLIED_AT);
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: applied,
      status: "interviewing",
      at: MOVED_AT,
      recordedAt: MOVED_AT,
    });

    expect(listCompanyApplications(database, viewed)).toMatchObject([
      {
        status: "interviewing",
        status_event_at: MOVED_AT,
        applied_at: APPLIED_AT,
      },
    ]);
  });
});

describe("listEndedApplications", () => {
  const KEY = `${COMPANY_KEY}|ui engineer`;

  function addTwin(): number {
    return insertPosting(database, {
      canonicalKey: KEY,
      title: "UI Engineer",
      company: COMPANY,
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    }).id;
  }

  function endAt(postingId: number, status: SavedJobStatus, endedAt: string) {
    const saved = saveAt(postingId, "applied", APPLIED_AT);
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId,
      status,
      at: endedAt,
      recordedAt: endedAt,
    });
    return saved;
  }

  test("returns Rejected, Withdrawn and No response under the same key, with the dates", () => {
    const viewed = addTwin();
    const rejected = addTwin();
    endAt(rejected, "rejected", MOVED_AT);

    expect(listEndedApplications(database, viewed)).toEqual([
      {
        posting_id: rejected,
        title: "UI Engineer",
        status: "rejected",
        closed_from: "applied",
        status_event_at: MOVED_AT,
        applied_at: APPLIED_AT,
      },
    ]);
  });

  test("leaves out the other statuses, the job itself, another key and a live application", () => {
    const viewed = addTwin();
    for (const status of [
      "accepted",
      "dismissed",
      "saved",
      "applied",
    ] as const) {
      saveAt(addTwin(), status, APPLIED_AT);
    }
    endAt(viewed, "withdrawn", MOVED_AT);
    endAt(addJob(`${COMPANY_KEY}|designer`), "rejected", MOVED_AT);

    expect(listEndedApplications(database, viewed)).toEqual([]);
  });

  test("puts the one that ended last first, and the newer saved job first of two that ended together", () => {
    const viewed = addTwin();
    const earlier = addTwin();
    endAt(earlier, "rejected", APPLIED_AT);
    const olderTwin = addTwin();
    endAt(olderTwin, "no_response", MOVED_AT);
    const newerTwin = addTwin();
    endAt(newerTwin, "withdrawn", MOVED_AT);

    expect(
      listEndedApplications(database, viewed).map(
        (application) => application.posting_id,
      ),
    ).toEqual([newerTwin, olderTwin, earlier]);
  });

  test("has no applied date for a job closed without being applied to", () => {
    const viewed = addTwin();
    const closed = addTwin();
    saveAt(closed, "withdrawn", MOVED_AT);

    expect(listEndedApplications(database, viewed)).toMatchObject([
      { status: "withdrawn", closed_from: "saved", applied_at: null },
    ]);
  });
});
