import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
  queueListingRead,
  recordListingError,
} from "../listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import { insertDismissedJob } from "../saved-job-queries.ts";
import { LATER, SAVED_AT } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

// One try failed, and nothing else is known of the page.
function failedPosting(key: string) {
  const posting = insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: "Quillfeather",
    location: undefined,
    url: undefined,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  });
  insertWaitingListing(database, posting.id, SAVED_AT);
  recordListingError(database, posting.id, "The site answered 503.");
  return posting;
}

describe("findJobDetails for an unread job that is not saved", () => {
  test("returns it with its error and the read that is queued", () => {
    const posting = failedPosting("later-try");
    queueListingRead(database, posting.id, new Date(LATER), new Date(SAVED_AT));

    expect(findJobDetails(database, posting.id)).toMatchObject({
      id: posting.id,
      read_status: "waiting",
      last_error: "The site answered 503.",
      read_task_status: "queued",
      read_task_run_after: LATER,
      savedJob: undefined,
    });
  });

  test("returns one with no more tries, at any age", () => {
    const posting = failedPosting("no-more");
    markListingMissing(database, posting.id, "No reader could read it.");
    database
      .prepare("UPDATE posting SET first_seen_at = ? WHERE id = ?")
      .run("2026-01-05T00:00:00.000Z", posting.id);

    expect(findJobDetails(database, posting.id)).toMatchObject({
      read_status: "missing",
      last_error: "No reader could read it.",
      read_task_status: null,
      read_task_run_after: null,
    });
  });

  test("returns undefined for one that was dismissed or filtered", () => {
    const dismissed = failedPosting("dismissed");
    insertDismissedJob(database, dismissed.id, LATER);
    const filtered = failedPosting("filtered");
    insertFilterVerdict(database, {
      postingId: filtered.id,
      profileVersionId: undefined,
      rule: "location",
      outcome: "filtered",
      reason: "Cannot apply from here.",
      createdAt: SAVED_AT,
    });

    expect(findJobDetails(database, dismissed.id)).toBeUndefined();
    expect(findJobDetails(database, filtered.id)).toBeUndefined();
  });
});
