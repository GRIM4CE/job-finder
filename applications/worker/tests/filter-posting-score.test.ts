import type { Database } from "@job-finder/database/database-connection";
import { saveListingRead } from "@job-finder/database/listing-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { storeBank } from "./bank-state.ts";
import { addWaitingPosting, NOW } from "./listing-state.ts";

const MINIMUM_CENTS = 16_000_000;

const filterPostingTask = createFilterPosting({
  createTypeSafeClient: createFakeTypeSafeClient,
  dailyCapDollars: 5,
});

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(minimumSalaryCents: number | undefined = undefined): void {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents,
    createdAt: NOW.toISOString(),
  });
}

function readPosting(
  isOpen = true,
  locationText: string | undefined = undefined,
): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen,
      locationText,
      salaryMinimumCents: 15_000_000,
      salaryMaximumCents: 15_000_000,
      salaryPeriod: "year",
      salaryCurrency: "USD",
      description: undefined,
      industry: undefined,
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  return postingId;
}

function readPostingIds() {
  return database
    .prepare(
      "SELECT json_extract(payload, '$.postingId') AS id FROM task WHERE kind = 'deep_read_posting' ORDER BY id",
    )
    .all()
    .map((row) => row.id);
}

function scoreTasks() {
  return database
    .prepare(
      "SELECT payload, status, run_after FROM task WHERE kind = 'score_posting' ORDER BY id",
    )
    .all();
}

describe("the filter_posting handler, leaving the score to the read", () => {
  test("queues a read and no score_posting task when every verdict passes and a profile exists", async () => {
    addProfile();
    const postingId = readPosting();

    await filterPostingTask(database, NOW, { postingId });

    expect(readPostingIds()).toEqual([postingId]);
    expect(scoreTasks()).toEqual([]);
  });

  test("queues none when a verdict is filtered, whether the closed rule or the salary rule says so", async () => {
    addProfile(MINIMUM_CENTS);
    const underpaid = readPosting();
    const closed = readPosting(false);

    await filterPostingTask(database, NOW, { postingId: underpaid });
    await filterPostingTask(database, NOW, { postingId: closed });

    expect(
      database
        .prepare(
          "SELECT DISTINCT posting_id FROM filter_verdict WHERE outcome = 'filtered' ORDER BY posting_id",
        )
        .all(),
    ).toEqual([{ posting_id: underpaid }, { posting_id: closed }]);
    expect(readPostingIds()).toEqual([]);
    expect(scoreTasks()).toEqual([]);
  });

  test("queues the read of a posting whose location passes and none for one Jev filters, and no score for either", async () => {
    storeBank(database);
    addProfile();
    const reachable = readPosting(true, "Remote, United States");
    const elsewhere = readPosting(true, "Germany only");

    await filterPostingTask(database, NOW, { postingId: reachable });
    await filterPostingTask(database, NOW, { postingId: elsewhere });

    expect(readPostingIds()).toEqual([reachable]);
    expect(scoreTasks()).toEqual([]);
  });

  test("queues none when there is no profile", async () => {
    const postingId = readPosting();

    await filterPostingTask(database, NOW, { postingId });

    expect(scoreTasks()).toEqual([]);
  });

  test("queues one read and no score, run twice and again after its task is done", async () => {
    addProfile();
    const postingId = readPosting();

    await filterPostingTask(database, NOW, { postingId });
    await filterPostingTask(database, NOW, { postingId });
    database.prepare("UPDATE task SET status = 'done'").run();
    await filterPostingTask(database, NOW, { postingId });

    expect(readPostingIds()).toEqual([postingId]);
    expect(scoreTasks()).toEqual([]);
  });

  test("queues none for a listing that is not read", async () => {
    addProfile();
    const postingId = addWaitingPosting(database);

    await filterPostingTask(database, NOW, { postingId });

    expect(scoreTasks()).toEqual([]);
  });
});
