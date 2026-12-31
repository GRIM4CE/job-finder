import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { claimDueTask } from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { postingTextHash } from "../deep-read-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import {
  findOwnerListing,
  markOwnerLinkMissing,
  READ_OWNER_LISTING_TASK_KIND,
  saveOwnerListing,
  saveWaitingLink,
} from "../owner-listing-queries.ts";
import { findPostingById, listFeedPostings } from "../posting-queries.ts";
import {
  insertDismissedJob,
  insertSavedJob,
  listSavedJobs,
} from "../saved-job-queries.ts";
import {
  addPassed,
  filterOut,
  replace,
  REPLACED_AT,
  tasksOf,
  TYPED_TEXT,
} from "./replaced-state.ts";
import { rowsOf, SAVED_AT, VIEWED_AT } from "./saved-job-state.ts";

const LINK = "https://careers.example.com/design-engineer";
const SECOND_LINK = "https://careers.example.com/platform-engineer";
const LATER = new Date("2026-12-10T11:00:00.000Z");
const PAGE = { sort: "date", limit: 20 } as const;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function linkReads() {
  return tasksOf(database).filter(
    (task) => task.kind === READ_OWNER_LISTING_TASK_KIND,
  );
}

function waitFor(postingId: number, url = LINK, now = REPLACED_AT): boolean {
  return saveWaitingLink(database, postingId, url, now);
}

function fail(postingId: number, url = LINK, errorText = "No answer."): void {
  markOwnerLinkMissing(database, { postingId, url, errorText });
}

function readLink(postingId: number, url = LINK): void {
  saveOwnerListing(
    database,
    {
      postingId,
      url,
      title: "Design Engineer",
      company: "Northwind Labs",
      description: TYPED_TEXT,
      readStatus: "read",
    },
    REPLACED_AT,
  );
}

describe("saveWaitingLink", () => {
  test("adds a waiting row with the link and queues its read past the budget", () => {
    const id = addPassed(database);

    expect(waitFor(id)).toBe(true);

    expect(findOwnerListing(database, id)).toEqual({
      posting_id: id,
      read_status: "waiting",
      url: LINK,
      description: null,
      text_hash: null,
      company_key: null,
      last_error: null,
      updated_at: REPLACED_AT.toISOString(),
    });
    expect(linkReads()).toEqual([
      {
        kind: READ_OWNER_LISTING_TASK_KIND,
        status: "queued",
        payload: { postingId: id, ignoreBudget: true },
        runAfter: REPLACED_AT.toISOString(),
      },
    ]);
  });

  test("leaves an earlier description, its time and its company, and clears the last error", () => {
    const id = addPassed(database);
    replace(database, id, { company: "Harborlight" });
    waitFor(id);
    fail(id);

    waitFor(id, SECOND_LINK, LATER);

    expect(findOwnerListing(database, id)).toEqual({
      posting_id: id,
      read_status: "waiting",
      url: SECOND_LINK,
      description: TYPED_TEXT,
      text_hash: postingTextHash(TYPED_TEXT),
      company_key: "harborlight",
      last_error: null,
      updated_at: REPLACED_AT.toISOString(),
    });
  });

  test("queues no second read while one is queued, and one more while one runs", () => {
    const id = addPassed(database);

    waitFor(id);
    waitFor(id, SECOND_LINK, LATER);
    expect(linkReads()).toHaveLength(1);

    claimDueTask(database, LATER, [READ_OWNER_LISTING_TASK_KIND]);
    waitFor(id, LINK, LATER);

    expect(linkReads().map((task) => task.status)).toEqual([
      "running",
      "queued",
    ]);
  });

  test("refuses a saved, a dismissed and a filtered job and no job, and changes nothing", () => {
    const saved = addPassed(database, "saved");
    const dismissed = addPassed(database, "dismissed");
    const filtered = addPassed(database, "filtered");
    insertSavedJob(database, saved, SAVED_AT);
    insertDismissedJob(database, dismissed, SAVED_AT);
    filterOut(database, filtered);
    const before = tasksOf(database);

    for (const id of [saved, dismissed, filtered, 999_999]) {
      expect(waitFor(id)).toBe(false);
    }

    expect(rowsOf(database, "owner_listing")).toEqual([]);
    expect(tasksOf(database)).toEqual(before);
  });
});

describe("markOwnerLinkMissing", () => {
  test("marks the row that waits for the link, with at most 500 characters of the error", () => {
    const id = addPassed(database);
    waitFor(id);

    fail(id, LINK, "e".repeat(600));

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "missing",
      url: LINK,
      last_error: "e".repeat(500),
    });
  });

  test("leaves a row that waits for another link, and one that waits for none", () => {
    const other = addPassed(database, "other");
    const typed = addPassed(database, "typed");
    const read = addPassed(database, "read");
    waitFor(other, SECOND_LINK);
    waitFor(typed);
    replace(database, typed);
    readLink(read);
    const before = rowsOf(database, "owner_listing");

    for (const id of [other, typed, read]) {
      fail(id);
    }

    expect(rowsOf(database, "owner_listing")).toEqual(before);
  });
});

// The posting link as the job page, a Search card and a saved card read it.
function linkOnEachScreen(postingId: number) {
  const onSearch = listFeedPostings(
    database,
    "new",
    VIEWED_AT,
    PAGE,
  ).postings.find((posting) => posting.id === postingId)?.url;
  const onJobPage = findJobDetails(database, postingId)?.url;
  insertSavedJob(database, postingId, SAVED_AT);
  const onSavedCard = listSavedJobs(database, "saved", PAGE).find(
    (job) => job.posting_id === postingId,
  )?.url;
  return { onJobPage, onSearch, onSavedCard };
}

function sameEverywhere(url: string) {
  return { onJobPage: url, onSearch: url, onSavedCard: url };
}

function alertLinkOf(postingId: number): string {
  return String(findPostingById(database, postingId)?.url);
}

describe("the posting link", () => {
  test("goes to the linked page after a read, and the alert's own stays on the posting", () => {
    const id = addPassed(database);
    const alertLink = alertLinkOf(id);
    waitFor(id);
    readLink(id);

    expect(linkOnEachScreen(id)).toEqual(sameEverywhere(LINK));
    expect(alertLinkOf(id)).toBe(alertLink);
    expect(alertLink).not.toBe(LINK);
  });

  test("goes to the link that could not be read after its text is typed", () => {
    const id = addPassed(database);
    waitFor(id);
    fail(id);
    replace(database, id);

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "typed",
      url: LINK,
    });
    expect(linkOnEachScreen(id)).toEqual(sameEverywhere(LINK));
  });

  test.each(["waiting", "missing"])(
    "goes to a later link while it is %s",
    (state) => {
      const id = addPassed(database);
      readLink(id);
      waitFor(id, SECOND_LINK);
      if (state === "missing") {
        fail(id, SECOND_LINK);
      }

      expect(linkOnEachScreen(id)).toEqual(sameEverywhere(SECOND_LINK));
    },
  );

  test("goes to the alert's page when the owner gave no link", () => {
    const id = addPassed(database);
    replace(database, id);

    expect(linkOnEachScreen(id)).toEqual(sameEverywhere(alertLinkOf(id)));
  });
});
