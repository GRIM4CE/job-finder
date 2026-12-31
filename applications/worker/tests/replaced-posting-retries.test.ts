import type { Database } from "@job-finder/database/database-connection";
import { queueDeepReadForPassedPosting } from "@job-finder/database/deep-read-queries";
import { findJobDetails } from "@job-finder/database/job-details-queries";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import { DEEP_READ_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { queueScorePosting } from "@job-finder/database/score-queries";
import { claimDueTask } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { TypeSafeClient } from "@job-finder/typesafe-client/typesafe-client";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFilterPosting } from "../filter-posting-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  addJustRead,
  addPassed,
  addProfileAndBank,
  drainThroughRetries,
  NEW_SCORE,
  replace,
  scoresOf,
  spendAllowance,
  TYPED_TEXT,
} from "./replaced-state.ts";

const LONG_OLD_TEXT = "The old text, long enough to be read. ".repeat(20);
// Only the typed text has these words.
const NEW_WORDS = "design system every screen";
const DOWN = "The service is down.";
const LAST_TRY = 3;
// Jev is made to refuse a text with these words.
const GERMANY_WORDS = "Only people in Germany can apply.";

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
  addProfileAndBank(database);
});

afterEach(() => {
  database.close();
});

// The owner saves with the month's budget already used up.
function saveWithNoBudget(postingId: number, now: Date = NOW): void {
  spendAllowance(database);
  replace(database, postingId, TYPED_TEXT, now);
}

function addReadQueued(): number {
  const id = addPassed(database, { description: LONG_OLD_TEXT });
  queueDeepReadForPassedPosting(database, id, NOW);
  return id;
}

async function expectNewScore(
  postingId: number,
  handlers: TaskHandlers = models.handlers,
): Promise<void> {
  await drainThroughRetries(database, handlers);
  expect(scoresOf(database)).toEqual([NEW_SCORE]);
  expect(findJobDetails(database, postingId)?.worth_applying).toBe(88);
  expect(
    models.scoringRequests.filter((sent) => sent.includes(NEW_WORDS)),
  ).toHaveLength(1);
  // No handler here takes the sorting under the profile's filters.
  expect(
    database
      .prepare(
        `SELECT kind FROM task
          WHERE status IN ('queued', 'running')
            AND kind NOT IN ('poll_mail', 'sort_by_profile_filters')`,
      )
      .all(),
  ).toEqual([]);
}

describe("a task of the old posting that is under way when the owner saves", () => {
  test("a read that then fails once is retried past the budget, and the job is scored", async () => {
    const id = addReadQueued();
    models.duringCall = {
      deep_read: () => {
        models.duringCall = {};
        saveWithNoBudget(id);
        throw new Error(DOWN);
      },
    };
    await expectNewScore(id);
  });

  test("a read that then fails for good leaves the job read and scored", async () => {
    const id = addReadQueued();
    let tries = 0;
    models.duringCall = {
      deep_read: () => {
        tries += 1;
        if (tries === LAST_TRY) {
          // The third try is two hours of the drain in.
          saveWithNoBudget(id, hoursAfter(NOW, 2));
        }
        if (tries <= LAST_TRY) {
          throw new Error(DOWN);
        }
      },
    };
    await expectNewScore(id);
  });

  test("a filter that then throws once is retried past the budget, and the job is scored", async () => {
    const id = addJustRead(database);
    let isThrown = false;
    await expectNewScore(id, {
      ...models.handlers,
      [FILTER_POSTING_TASK_KIND]: async (...run) => {
        if (!isThrown) {
          isThrown = true;
          saveWithNoBudget(id);
          throw new Error(DOWN);
        }
        await models.handlers[FILTER_POSTING_TASK_KIND](...run);
      },
    });
  });

  test("a score call that then fails once is made again for the new text", async () => {
    const id = addPassed(database);
    queueScorePosting(database, id, NOW);
    models.duringCall = {
      scoring: () => {
        models.duringCall = {};
        saveWithNoBudget(id);
        throw new Error(DOWN);
      },
    };
    await expectNewScore(id);
  });

  test("a filter left running by a worker that died after storing its verdicts is run again past the budget, and the job is scored", async () => {
    const id = addJustRead(database);
    const filter = claimDueTask(database, NOW, [FILTER_POSTING_TASK_KIND]);
    await models.handlers[FILTER_POSTING_TASK_KIND](
      database,
      NOW,
      JSON.parse(filter?.payload ?? ""),
    );
    saveWithNoBudget(id);
    await expectNewScore(id);
  });

  test("a read left running by a worker that died is run again past the budget, and the job is scored", async () => {
    const id = addReadQueued();
    claimDueTask(database, NOW, [DEEP_READ_POSTING_TASK_KIND]);
    saveWithNoBudget(id);
    await expectNewScore(id);
  });
});

// The fake Jev goes by a listing's place alone, so a text with the Germany words
// is sent to it as a listing in Germany. onAsk runs while the call is under way.
function filteringByText(onAsk: () => void): TaskHandlers {
  const { createTypeSafeClient } = models.dependencies;
  const refusing = (context: TypeSafeClient["context"]): TypeSafeClient => {
    const client = createTypeSafeClient(context);
    return {
      context,
      systemOne: {
        ask(request, options) {
          onAsk();
          const { listing } = request.state as { listing?: object };
          const isRefused = JSON.stringify(listing)?.includes(GERMANY_WORDS);
          const state = {
            ...(request.state as object),
            listing: { ...listing, location: "Germany only" },
          };
          return client.systemOne.ask(
            isRefused ? { ...request, state } : request,
            options,
          );
        },
      },
    };
  };
  return {
    ...models.handlers,
    [FILTER_POSTING_TASK_KIND]: createFilterPosting({
      ...models.dependencies,
      createTypeSafeClient: refusing,
    }),
  };
}

function locationOutcomes() {
  return database
    .prepare("SELECT outcome FROM filter_verdict WHERE rule = 'location'")
    .all()
    .map((row) => row.outcome);
}

describe("a filter of the old text that is under way when the owner saves", () => {
  test("stores nothing of what it then finds, and the new text is filtered, read and scored", async () => {
    const id = addJustRead(database, { description: GERMANY_WORDS });
    let isSaved = false;
    await expectNewScore(
      id,
      filteringByText(() => {
        if (!isSaved) {
          isSaved = true;
          saveWithNoBudget(id);
        }
      }),
    );
    expect(locationOutcomes()).toEqual(["pass"]);
  });

  test("leaves the filtering to the new text's own filter when it fails for good", async () => {
    const id = addJustRead(database);
    let tries = 0;
    const handlers = filteringByText(() => {});
    await drainThroughRetries(database, {
      ...handlers,
      [FILTER_POSTING_TASK_KIND]: async (...run) => {
        tries += 1;
        if (tries === LAST_TRY) {
          replace(database, id, GERMANY_WORDS, hoursAfter(NOW, 2));
        }
        if (tries <= LAST_TRY) {
          throw new Error(DOWN);
        }
        await handlers[FILTER_POSTING_TASK_KIND](...run);
      },
    });
    expect(locationOutcomes()).toEqual(["filtered"]);
    expect(findJobDetails(database, id)).toBeUndefined();
    expect(models.claudeFeatures).toEqual([]);
  });
});
