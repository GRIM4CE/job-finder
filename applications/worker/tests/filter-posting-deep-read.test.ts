import type { Database } from "@job-finder/database/database-connection";
import { insertDeepRead } from "@job-finder/database/deep-read-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { hoursBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createFilterPosting,
  failFilterPosting,
} from "../filter-posting-handler.ts";
import { addWaitingPosting, NOW } from "./listing-state.ts";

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

function readPosting(isOpen = true, hoursOld = 1): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: "Build the editor.",
      industry: undefined,
      postedAt: hoursBefore(NOW, hoursOld).toISOString(),
    },
    NOW.toISOString(),
  );
  return postingId;
}

function deepReadTasks() {
  return database
    .prepare(
      "SELECT payload, status, run_after FROM task WHERE kind = 'deep_read_posting' ORDER BY id",
    )
    .all();
}

function queuedFor(postingId: number) {
  return {
    payload: JSON.stringify({ postingId }),
    status: "queued",
    run_after: NOW.toISOString(),
  };
}

describe("the filter_posting handler, queueing the deep read", () => {
  test("queues one deep_read_posting task for a posting that passes, with no profile, and none on a second run", async () => {
    const postingId = readPosting();

    await filterPostingTask(database, NOW, { postingId });
    await filterPostingTask(database, NOW, { postingId });

    expect(deepReadTasks()).toEqual([queuedFor(postingId)]);
  });

  test("queues one when the filter itself failed for the last time", () => {
    const postingId = readPosting();

    failFilterPosting(database, NOW, { postingId }, "It broke.");

    expect(deepReadTasks()).toEqual([queuedFor(postingId)]);
  });

  test("stores the verdicts and the task together or not at all", async () => {
    const postingId = readPosting();
    database.exec(
      `CREATE TRIGGER refuse_deep_read BEFORE INSERT ON task
        WHEN NEW.kind = 'deep_read_posting'
        BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    );

    await expect(
      filterPostingTask(database, NOW, { postingId }),
    ).rejects.toThrow("refused");

    expect(database.prepare("SELECT * FROM filter_verdict").all()).toEqual([]);
  });

  test("queues none for a posting that is filtered out, dismissed or past its 48 hours", async () => {
    const closed = readPosting(false);
    const dismissed = readPosting();
    insertDismissedJob(database, dismissed, NOW.toISOString());
    const old = readPosting(true, 48);

    for (const postingId of [closed, dismissed, old]) {
      await filterPostingTask(database, NOW, { postingId });
      failFilterPosting(database, NOW, { postingId }, "It broke.");
    }

    expect(deepReadTasks()).toEqual([]);
  });

  test("queues none for a posting that was already read", async () => {
    const postingId = readPosting();
    insertDeepRead(database, {
      state: "over_budget",
      postingId,
      model: "a-model",
      skillListVersion: 1,
      textHash: "a-hash",
      createdAt: NOW.toISOString(),
    });

    await filterPostingTask(database, NOW, { postingId });

    expect(deepReadTasks()).toEqual([]);
  });
});
