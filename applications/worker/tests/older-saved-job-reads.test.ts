import type { Database } from "@job-finder/database/database-connection";
import {
  findPostingRead,
  postingTextHash,
  queueDeepReadOnRequest,
} from "@job-finder/database/deep-read-queries";
import {
  hasFilteredVerdict,
  hasFilterVerdict,
} from "@job-finder/database/filter-verdict-queries";
import { findKnockoutCheck } from "@job-finder/database/knockout-check-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import {
  MIGRATIONS_FOLDER,
  readMigrationFiles,
} from "@job-finder/database/migration-runner";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { insertSavedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { runTick } from "../tick.ts";
import { addWaitingPosting, DAILY_CAP_DOLLARS, NOW } from "./listing-state.ts";
import { FAILURE_STEPS, recordingModels } from "./recording-models.ts";

// Past any allowance, which is at most 31 days of the daily cap.
const MORE_THAN_THE_ALLOWANCE = 1_000_000_000;
// Padded past the shortest text that is read.
const DESCRIPTION = [
  "About the team",
  "- Build new editor features in React with TypeScript.",
  "- Five years of professional experience building web products is required.",
]
  .join("\n")
  .padEnd(SHORTEST_READABLE_DESCRIPTION, "\nThe team writes things down.");
const [MIGRATION] = readMigrationFiles(MIGRATIONS_FOLDER).filter((file) =>
  file.fileName.endsWith("-queue-reads-of-older-saved-jobs.sql"),
);

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  });
});

afterEach(() => {
  database.close();
});

// A job saved long ago that passed the filter and was never read, with the
// task the migration queues for it.
async function addOlderSavedJob(): Promise<number> {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: DESCRIPTION,
      industry: undefined,
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  await createFilterPosting({
    createTypeSafeClient: createFakeTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  })(database, NOW, { postingId });
  database.prepare("DELETE FROM task").run();
  insertSavedJob(database, postingId, NOW.toISOString());
  database.exec(MIGRATION.sql);
  return postingId;
}

// The migration's task is due a minute after the real time it ran at.
function dueTime(): Date {
  return minutesAfter(new Date(), 2);
}

function tick(models: ReturnType<typeof recordingModels>, at: Date) {
  return runTick(database, at, models.handlers, FAILURE_STEPS);
}

function tasksOf(kind: string) {
  return database
    .prepare(
      "SELECT payload, status, attempts FROM task WHERE kind = ? ORDER BY id",
    )
    .all(kind)
    .map((row) => ({ ...row }));
}

function retryQueuesANewRead(postingId: number, at: Date): void {
  expect(queueDeepReadOnRequest(database, postingId, at)).toBe(true);
  expect(tasksOf("deep_read_posting").at(-1)).toEqual({
    payload: JSON.stringify({ postingId, ignoreBudget: true }),
    status: "queued",
    attempts: 0,
  });
}

describe("a read the migration queued for an older saved job", () => {
  test("stores a done read with its asks and a knockout check, and queues no score", async () => {
    const postingId = await addOlderSavedJob();
    const models = recordingModels();
    // Only its age keeps the score away.
    expect(hasFilterVerdict(database, postingId)).toBe(true);
    expect(hasFilteredVerdict(database, postingId)).toBe(false);

    expect(await tick(models, dueTime())).toBe("done");

    const read = findPostingRead(database, postingId);
    expect(read?.latest.state).toBe("done");
    expect(read?.asks.map((ask) => ask.name)).toEqual([
      "frontend development",
      "React",
      "TypeScript",
      "professional experience",
    ]);
    expect(
      findKnockoutCheck(database, postingId, postingTextHash(DESCRIPTION)),
    ).toBeDefined();
    expect(tasksOf("score_posting")).toEqual([]);
    expect(models.claudeFeatures).toEqual(["deep_read"]);
  });

  test("stores a failed read after its third try, queues no score, and Retry queues a new read", async () => {
    const postingId = await addOlderSavedJob();
    const models = recordingModels();
    models.failing = new Set(["deep_read"]);
    const start = dueTime();

    for (const minutes of [0, 1, 2]) {
      expect(await tick(models, minutesAfter(start, minutes))).toBe("failed");
    }

    expect(tasksOf("deep_read_posting")).toMatchObject([
      { status: "failed", attempts: 3 },
    ]);
    expect(findPostingRead(database, postingId)?.latest.state).toBe("failed");
    expect(tasksOf("score_posting")).toEqual([]);
    retryQueuesANewRead(postingId, minutesAfter(start, 3));
  });

  test("stores an over_budget read with no call, queues no score, and Retry queues a new read", async () => {
    const postingId = await addOlderSavedJob();
    const models = recordingModels();
    const at = dueTime();
    recordModelCall(database, {
      feature: "scoring",
      provider: "anthropic",
      model: "a-model",
      inputTokens: 1,
      outputTokens: 1,
      costMicrodollars: MORE_THAN_THE_ALLOWANCE,
      postingId: undefined,
      createdAt: at.toISOString(),
    });

    expect(await tick(models, at)).toBe("done");

    expect(findPostingRead(database, postingId)?.latest.state).toBe(
      "over_budget",
    );
    expect(models.claudeFeatures).toEqual([]);
    expect(tasksOf("score_posting")).toEqual([]);
    retryQueuesANewRead(postingId, minutesAfter(at, 1));
  });
});
