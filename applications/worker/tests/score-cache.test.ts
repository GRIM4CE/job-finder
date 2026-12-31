import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import type { Database } from "@job-finder/database/database-connection";
import {
  type ModelCallFeature,
  recordModelCall,
} from "@job-finder/database/model-call-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  queueScorePosting,
  SCORE_POSTING_TASK_KIND,
} from "@job-finder/database/score-queries";
import { claimDueTask, queueTask } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { isScoreCacheUsed } from "../score-cache.ts";
import { createScorePosting } from "../score-posting-handler.ts";
import { runTick } from "../tick.ts";
import { DAILY_CAP_DOLLARS } from "./listing-state.ts";
import { addPassed } from "./replaced-state.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function queueScore(runAfter: Date): void {
  queueTask(database, SCORE_POSTING_TASK_KIND, { postingId: 1 }, runAfter, NOW);
}

function addCall(
  counts: { cacheWriteTokens?: number; cacheReadTokens?: number },
  feature: ModelCallFeature = "scoring",
): void {
  recordModelCall(database, {
    feature,
    provider: "anthropic",
    model: "claude-opus-5-6",
    inputTokens: 500,
    outputTokens: 1000,
    ...counts,
    costMicrodollars: 1,
    postingId: undefined,
    createdAt: NOW.toISOString(),
  });
}

describe("isScoreCacheUsed, with tasks waiting", () => {
  test("is yes with another score due", () => {
    queueScore(NOW);

    expect(isScoreCacheUsed(database, NOW)).toBe(true);
  });

  test("is no with one queued for later", () => {
    queueScore(minutesAfter(NOW, 1));

    expect(isScoreCacheUsed(database, NOW)).toBe(false);
  });

  test("is no with none, and another kind's due task does not count", () => {
    queueTask(database, "deep_read_posting", { postingId: 1 }, NOW, NOW);

    expect(isScoreCacheUsed(database, NOW)).toBe(false);
  });

  test("is no with the running task alone", () => {
    queueScore(NOW);
    expect(
      claimDueTask(database, NOW, [SCORE_POSTING_TASK_KIND]),
    ).toMatchObject({ status: "running" });

    expect(isScoreCacheUsed(database, NOW)).toBe(false);
  });
});

describe("isScoreCacheUsed, after a score", () => {
  test.each([
    ["wrote to the cache", { cacheWriteTokens: 3000, cacheReadTokens: 0 }],
    ["read from it", { cacheWriteTokens: 0, cacheReadTokens: 2500 }],
  ])("is yes 3 minutes after one that %s, and no after 4", (_name, counts) => {
    addCall(counts);

    expect(isScoreCacheUsed(database, minutesAfter(NOW, 3))).toBe(true);
    expect(isScoreCacheUsed(database, minutesAfter(NOW, 4))).toBe(false);
  });

  test("is no after a score that did not use the cache", () => {
    addCall({ cacheWriteTokens: 0, cacheReadTokens: 0 });

    expect(isScoreCacheUsed(database, minutesAfter(NOW, 1))).toBe(false);
  });

  test("is no after another feature's call that used it", () => {
    addCall({ cacheReadTokens: 2500 }, "deep_read");

    expect(isScoreCacheUsed(database, minutesAfter(NOW, 1))).toBe(false);
  });
});

describe("the score task and the cache", () => {
  function runScore(minutes: number) {
    return runTick(database, minutesAfter(NOW, minutes), {
      [SCORE_POSTING_TASK_KIND]: createScorePosting({
        createClaudeClient: createFakeClaudeClient,
        dailyCapDollars: DAILY_CAP_DOLLARS,
      }),
    });
  }

  test("sends one job alone as before, and of two that wait caches both, the last one too", async () => {
    insertProfileVersion(database, {
      body: "Ten years building web products.",
      minimumSalaryCents: 15_000_000,
      createdAt: NOW.toISOString(),
    });
    const [alone, first, second] = [1, 2, 3].map(() => addPassed(database));
    queueScorePosting(database, alone, NOW);
    await runScore(0);
    queueScorePosting(database, first, NOW);
    queueScorePosting(database, second, NOW);

    await runScore(10);
    await runScore(10);

    expect(
      database
        .prepare(
          "SELECT posting_id, cache_read_tokens FROM model_call ORDER BY id",
        )
        .all()
        .map((row) => ({ ...row })),
    ).toEqual([
      { posting_id: alone, cache_read_tokens: null },
      { posting_id: first, cache_read_tokens: 2500 },
      { posting_id: second, cache_read_tokens: 2500 },
    ]);
  });
});
