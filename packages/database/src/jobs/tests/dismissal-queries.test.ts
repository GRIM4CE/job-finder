import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { dismissForGood, findEarlierDismissal } from "../dismissal-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import {
  changeSavedJobStatus,
  insertDismissedJob,
  insertSavedJob,
} from "../saved-job-queries.ts";
import { rowsOf } from "./saved-job-state.ts";

const FIRST = "2026-12-01T09:00:00.000Z";
const SECOND = "2026-12-05T09:00:00.000Z";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function add(canonicalKey = "northwind labs|design engineer"): number {
  return insertPosting(database, {
    canonicalKey,
    title: "Design Engineer",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: FIRST,
    lastSeenAt: FIRST,
  }).id;
}

describe("findEarlierDismissal", () => {
  test("gives the last dismissal among the earlier postings of the job", () => {
    insertDismissedJob(database, add(), FIRST);
    insertDismissedJob(database, add(), SECOND);

    expect(findEarlierDismissal(database, add())).toBe(SECOND);
  });

  test("gives when a saved job was dismissed, not when it was saved", () => {
    const earlier = add();
    const saved = insertSavedJob(database, earlier, FIRST);
    changeSavedJobStatus(database, {
      savedJobId: saved?.id ?? 0,
      postingId: earlier,
      status: "dismissed",
      at: SECOND,
      recordedAt: SECOND,
    });

    expect(findEarlierDismissal(database, add())).toBe(SECOND);
  });

  test("gives none for another job's dismissal, its own, or one that was brought back", () => {
    insertDismissedJob(database, add("northwind labs|web engineer"), FIRST);
    const broughtBack = add();
    const dismissed = insertDismissedJob(database, broughtBack, FIRST);
    changeSavedJobStatus(database, {
      savedJobId: dismissed?.id ?? 0,
      postingId: broughtBack,
      status: "rejected",
      at: SECOND,
      recordedAt: SECOND,
    });
    const own = add();
    insertDismissedJob(database, own, SECOND);

    expect(findEarlierDismissal(database, own)).toBeUndefined();
  });
});

describe("dismissForGood", () => {
  test("dismisses the job, with its event, and marks it never to come back", () => {
    dismissForGood(database, add(), FIRST);

    expect(rowsOf(database, "saved_job")).toMatchObject([
      { status: "dismissed", closed_from: null, never_show_at: FIRST },
    ]);
    expect(rowsOf(database, "status_event")).toMatchObject([
      { from_status: null, to_status: "dismissed", at: FIRST },
    ]);
  });

  test("leaves a job that is saved by now as it is", () => {
    const id = add();
    insertSavedJob(database, id, FIRST);

    dismissForGood(database, id, SECOND);

    expect(rowsOf(database, "saved_job")).toMatchObject([
      { status: "saved", never_show_at: null },
    ]);
  });
});
