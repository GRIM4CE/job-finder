import { daysBefore, hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { addBoardPosting } from "../add-board-posting.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  insertPosting,
  listFeedPostings,
  recordPostingSeen,
} from "../posting-queries.ts";
import {
  isPostingTooOld,
  queueScoresForUnscoredPostings,
} from "../score-queries.ts";
import { boardPosting, NOW } from "./board-job-state.ts";
import { addReadListing } from "./saved-job-state.ts";

const TWENTY_DAYS_AGO = daysBefore(NOW, 20).toISOString();

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function passFilter(postingId: number): void {
  insertFilterVerdict(database, {
    postingId,
    profileVersionId: undefined,
    rule: "closed",
    outcome: "pass",
    reason: "Passes.",
    createdAt: NOW.toISOString(),
  });
}

// A board's job that its board posted 20 days before the app added it.
function addOldBoardJob(): number {
  const id = addBoardPosting(
    database,
    boardPosting({ postedAt: TWENTY_DAYS_AGO }),
    NOW,
  );
  passFilter(id);
  return id;
}

function addAlertJob(company: string, postedAt: string): number {
  const { id } = insertPosting(database, {
    canonicalKey: `${company}|engineer`,
    title: "Engineer",
    company,
    location: undefined,
    url: undefined,
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  });
  addReadListing(database, id);
  database
    .prepare("UPDATE listing SET posted_at = ? WHERE posting_id = ?")
    .run(postedAt, id);
  return id;
}

function shownAt(moment: Date): number[] {
  return listFeedPostings(database, "new", moment, { limit: 10 }).postings.map(
    (posting) => posting.id,
  );
}

describe("the age of a posting from a board", () => {
  test("shows for 48 hours from when it was added, whenever it was posted", () => {
    const id = addOldBoardJob();

    expect(shownAt(hoursAfter(NOW, 47))).toEqual([id]);
    expect(shownAt(hoursAfter(NOW, 49))).toEqual([]);
  });

  test("is scored within those 48 hours", () => {
    const id = addOldBoardJob();

    expect(isPostingTooOld(database, id, hoursAfter(NOW, 47))).toBe(false);
    expect(isPostingTooOld(database, id, hoursAfter(NOW, 49))).toBe(true);
    expect(queueScoresForUnscoredPostings(database, hoursAfter(NOW, 47))).toBe(
      1,
    );
  });

  test("keeps its first-seen time when an alert from before it was added is read later", () => {
    const id = addOldBoardJob();

    recordPostingSeen(database, id, daysBefore(NOW, 5).toISOString());

    expect(shownAt(NOW)).toEqual([id]);
  });

  test("leaves a posting from an alert to its posted time", () => {
    addAlertJob("Northwind Labs", daysBefore(NOW, 3).toISOString());

    expect(shownAt(NOW)).toEqual([]);
  });

  test("orders the list by the time each posting's age counts from", () => {
    const fromBoard = addOldBoardJob();
    const fromAlert = addAlertJob(
      "Northwind Labs",
      daysBefore(NOW, 1).toISOString(),
    );

    expect(shownAt(NOW)).toEqual([fromBoard, fromAlert]);
  });

  test("keeps the time its board gave as its posted time", () => {
    addOldBoardJob();

    const [posting] = listFeedPostings(database, "new", NOW, {
      limit: 10,
    }).postings;

    expect(posting?.posted_at).toBe(TWENTY_DAYS_AGO);
  });
});
