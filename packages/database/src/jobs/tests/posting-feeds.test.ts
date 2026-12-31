import { hoursBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  listFeedPostings,
  type PostingFeed,
  recordPostingSeen,
} from "../posting-queries.ts";
import { countJobsByView } from "../saved-job-queries.ts";
import {
  insertScore,
  queueScoreAfterRead,
  queueScoresForUnscoredPostings,
} from "../score-queries.ts";
import { addPosting, saveNew } from "./saved-job-state.ts";

const NOW = new Date("2026-12-20T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function hoursAgo(hours: number): string {
  return hoursBefore(NOW, hours).toISOString();
}

function addPostingAged(
  key: string,
  ages: { readonly seen: number; readonly posted?: number },
): number {
  const { id } = addPosting(database, key);
  database
    .prepare("UPDATE posting SET first_seen_at = ? WHERE id = ?")
    .run(hoursAgo(ages.seen), id);
  database
    .prepare("UPDATE listing SET posted_at = ? WHERE posting_id = ?")
    .run(ages.posted === undefined ? null : hoursAgo(ages.posted), id);
  return id;
}

function addProfile(): number {
  return insertProfileVersion(database, {
    body: "Builds web products.",
    minimumSalaryCents: undefined,
    createdAt: hoursAgo(1),
  }).id;
}

function score(postingId: number, profileId: number, worth: number): void {
  insertScore(database, {
    postingId,
    profileVersionId: profileId,
    canDo: 90,
    wantIt: 90,
    worthApplying: worth,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: hoursAgo(1),
  });
}

function keysOf(feed: PostingFeed): string[] {
  return listFeedPostings(database, feed, NOW, { limit: 100 }).postings.map(
    (row) => row.canonical_key,
  );
}

describe("the age of a posting", () => {
  test("is counted from when it was posted, and drops it at 48 hours", () => {
    addPostingAged("posted-47-hours-ago", { seen: 1, posted: 47 });
    addPostingAged("posted-48-hours-ago", { seen: 1, posted: 48 });

    expect(keysOf("new")).toEqual(["posted-47-hours-ago"]);
    expect(countJobsByView(database, NOW).new).toBe(1);
  });

  test("is counted from when it was first seen when the listing gives no date", () => {
    addPostingAged("seen-47-hours-ago", { seen: 47 });
    addPostingAged("seen-48-hours-ago", { seen: 48 });

    expect(keysOf("new")).toEqual(["seen-47-hours-ago"]);
  });

  test("does not start again when a later alert repeats the posting", () => {
    const id = addPostingAged("repeated", { seen: 60 });
    recordPostingSeen(database, id, hoursAgo(1));

    expect(keysOf("new")).toEqual([]);
  });

  test("orders the list by the posted time, newest first", () => {
    addPostingAged("seen-first", { seen: 10, posted: 12 });
    addPostingAged("posted-last", { seen: 20, posted: 2 });
    addPostingAged("no-date", { seen: 5 });

    expect(keysOf("new")).toEqual(["posted-last", "no-date", "seen-first"]);
  });

  test("orders the list by score when asked, the unscored last and by date", () => {
    const profile = addProfile();
    score(addPostingAged("seventy", { seen: 1 }), profile, 70);
    addPostingAged("older-unscored", { seen: 9 });
    score(addPostingAged("ninety", { seen: 20 }), profile, 90);
    addPostingAged("newer-unscored", { seen: 2 });

    const { postings } = listFeedPostings(database, "new", NOW, {
      limit: 100,
      sort: "score",
    });

    expect(postings.map((row) => row.canonical_key)).toEqual([
      "ninety",
      "seventy",
      "newer-unscored",
      "older-unscored",
    ]);
  });

  test("never takes a saved job out of its view", () => {
    saveNew(database, "saved");

    expect(countJobsByView(database, NOW).saved).toBe(1);
  });
});

describe("the score of a posting", () => {
  test("puts one under 60 in low and not in new, and keeps 60 and an unscored one in new", () => {
    const profile = addProfile();
    score(addPostingAged("sixty", { seen: 1 }), profile, 60);
    score(addPostingAged("fifty-nine", { seen: 2 }), profile, 59);
    addPostingAged("unscored", { seen: 3 });

    expect(keysOf("new")).toEqual(["sixty", "unscored"]);
    expect(keysOf("low")).toEqual(["fifty-nine"]);
    expect(countJobsByView(database, NOW)).toMatchObject({ new: 2, low: 1 });
  });

  test("is the latest one", () => {
    const first = addProfile();
    const id = addPostingAged("rescored", { seen: 1 });
    score(id, first, 40);
    score(id, addProfile(), 75);

    expect(keysOf("new")).toEqual(["rescored"]);
    expect(keysOf("low")).toEqual([]);
  });

  test("does not keep an old posting in low", () => {
    score(addPostingAged("old", { seen: 1, posted: 50 }), addProfile(), 30);

    expect(keysOf("low")).toEqual([]);
  });
});

describe("queueing scores", () => {
  test("skips a posting that is too old to show", () => {
    const old = addPostingAged("old", { seen: 1, posted: 50 });
    const current = addPostingAged("current", { seen: 1, posted: 5 });
    addProfile();

    const options = { isBudgetIgnored: false };
    expect(queueScoreAfterRead(database, old, NOW, options)).toBe(false);
    expect(queueScoreAfterRead(database, current, NOW, options)).toBe(true);
  });

  test("skips old postings when the first profile is saved", () => {
    addPostingAged("old", { seen: 1, posted: 50 });
    addPostingAged("current", { seen: 1, posted: 5 });

    expect(queueScoresForUnscoredPostings(database, NOW)).toBe(1);
  });
});
