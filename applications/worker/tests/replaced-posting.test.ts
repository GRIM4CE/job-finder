import type { Database } from "@job-finder/database/database-connection";
import {
  findPostingRead,
  queueDeepReadForPassedPosting,
} from "@job-finder/database/deep-read-queries";
import { findJobDetails } from "@job-finder/database/job-details-queries";
import {
  FILTER_POSTING_TASK_KIND,
  READ_LISTING_TASK_KIND,
} from "@job-finder/database/listing-queries";
import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import { DEEP_READ_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import {
  insertScore,
  queueScoreOnRequest,
  queueScorePosting,
  SCORE_POSTING_TASK_KIND,
} from "@job-finder/database/score-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createReadListing, failReadListing } from "../read-listing-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import {
  addWaitingPosting,
  fixtureClient,
  listingOf,
  NOW,
} from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  addNeverRead,
  addPassed,
  addProfileAndBank,
  drainThroughRetries,
  drainTasks,
  NEW_SCORE,
  replace,
  scoresOf,
  spendAllowance,
  TYPED_TEXT,
} from "./replaced-state.ts";

const SOON_AFTER = new Date("2026-12-11T12:00:01.000Z");

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
});

afterEach(() => {
  database.close();
});

function drain(
  now: Date = NOW,
  handlers: TaskHandlers = models.handlers,
): Promise<void> {
  return drainTasks(database, handlers, now);
}

function addOldScore(postingId: number, profileVersionId: number): void {
  insertScore(database, {
    postingId,
    profileVersionId,
    canDo: 40,
    wantIt: 41,
    worthApplying: 42,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    summary: "The old summary.",
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: "2026-12-11T11:00:00.000Z",
  });
}

function readStates() {
  return database
    .prepare("SELECT state FROM deep_read ORDER BY id")
    .all()
    .map((row) => row.state);
}

function countOf(kind: string): number {
  return database.prepare("SELECT id FROM task WHERE kind = ?").all(kind)
    .length;
}

function tasksOfKind(kind: string) {
  return database
    .prepare("SELECT status, attempts, payload FROM task WHERE kind = ?")
    .all(kind)
    .map(({ status, attempts, payload }) => ({
      status,
      attempts,
      payload: JSON.parse(String(payload)) as unknown,
    }));
}

function callsFor(feature: ModelCallFeature): number {
  return models.claudeFeatures.filter((asked) => asked === feature).length;
}

describe("tasks that were queued before the owner saved", () => {
  test("a queued filter runs past the budget, and the read it queues does too", async () => {
    addProfileAndBank(database);
    const id = addNeverRead(database);
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, run_after, created_at)
         VALUES ('filter_posting', ?, 'queued', '2027-01-01T00:00:00.000Z', ?)`,
      )
      .run(JSON.stringify({ postingId: id }), NOW.toISOString());
    spendAllowance(database);
    replace(database, id);
    await drain();
    expect(countOf(FILTER_POSTING_TASK_KIND)).toBe(1);
    expect(models.locationRequests).toHaveLength(1);
    expect(readStates()).toEqual(["done"]);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  });

  test("a queued read runs past the budget", async () => {
    addProfileAndBank(database);
    const id = addPassed(database);
    queueDeepReadForPassedPosting(database, id, NOW);
    spendAllowance(database);
    replace(database, id);
    await drain();
    expect(countOf(DEEP_READ_POSTING_TASK_KIND)).toBe(1);
    expect(readStates()).toEqual(["done"]);
  });

  test("an old score task that starts before the new read has ended makes no call", async () => {
    addProfileAndBank(database);
    const id = addPassed(database);
    queueScorePosting(database, id, NOW);
    replace(database, id);
    await drain(NOW, {
      [SCORE_POSTING_TASK_KIND]: models.handlers[SCORE_POSTING_TASK_KIND],
    });
    expect(tasksOfKind(SCORE_POSTING_TASK_KIND)).toMatchObject([
      { status: "done" },
    ]);
    expect(models.claudeFeatures).toEqual([]);
    expect(scoresOf(database)).toEqual([]);
  });

  test("with the budget used up, a score task queued before the save still ends in a new score", async () => {
    const profileId = addProfileAndBank(database);
    const id = addPassed(database);
    addOldScore(id, profileId);
    queueScorePosting(database, id, NOW);
    spendAllowance(database);
    replace(database, id, TYPED_TEXT, SOON_AFTER);
    await drain(SOON_AFTER);
    expect(countOf(SCORE_POSTING_TASK_KIND)).toBe(1);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  });

  test("with the budget used up, a read of the old text that ends after the save still ends in a new score", async () => {
    addProfileAndBank(database);
    const id = addPassed(database, {
      description: "The old text, long enough to be read. ".repeat(20),
    });
    queueDeepReadForPassedPosting(database, id, NOW);
    models.duringCall = {
      deep_read: () => {
        models.duringCall = {};
        spendAllowance(database);
        replace(database, id, TYPED_TEXT, SOON_AFTER);
      },
    };
    await drain(SOON_AFTER);
    expect(callsFor("deep_read")).toBe(2);
    expect(callsFor("scoring")).toBe(1);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  });
});

describe("a replaced job that was marked as too little text", () => {
  async function markedJob(): Promise<number> {
    addProfileAndBank(database);
    const id = addPassed(database);
    queueDeepReadForPassedPosting(database, id, NOW);
    await drain();
    expect(readStates()).toEqual(["too_short"]);
    models.claudeFeatures.length = 0;
    return id;
  }

  test("is read and scored with a longer text", async () => {
    const id = await markedJob();
    replace(database, id, TYPED_TEXT, SOON_AFTER);
    await drain(SOON_AFTER);
    expect(findPostingRead(database, id)?.latest.state).toBe("done");
    expect(models.claudeFeatures).toEqual(["deep_read", "scoring"]);
  });

  test("is marked again and scored without a read with a short one", async () => {
    const id = await markedJob();
    replace(database, id, "Still too little to read.", SOON_AFTER);
    await drain(SOON_AFTER);
    expect(findPostingRead(database, id)?.latest.state).toBe("too_short");
    expect(models.claudeFeatures).toEqual(["scoring"]);
  });
});

describe("a replaced job whose listing was never read", () => {
  test("sends Jev the typed text and no location, and passes unknown pay", async () => {
    addProfileAndBank(database);
    const id = addNeverRead(database);
    database.exec("UPDATE posting SET location = 'Berlin'");
    replace(database, id);
    await drain();
    expect(models.locationRequests).toHaveLength(1);
    const [request] = models.locationRequests;
    expect((request.state as { listing: unknown }).listing).toEqual({
      description: TYPED_TEXT.trim(),
    });
    expect(
      database
        .prepare("SELECT outcome FROM filter_verdict WHERE rule = 'salary'")
        .all()
        .map((row) => row.outcome),
    ).toEqual(["pass"]);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  });

  test("passes, and is read and scored, when only the location call fails", async () => {
    addProfileAndBank(database);
    const id = addNeverRead(database);
    models.failing = new Set(["location_check"]);
    spendAllowance(database);
    replace(database, id);
    await drainThroughRetries(database, models.handlers);
    expect(tasksOfKind(FILTER_POSTING_TASK_KIND)).toMatchObject([
      { status: "done", attempts: 1 },
    ]);
    expect(readStates()).toEqual(["done"]);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
    expect(findJobDetails(database, id)?.worth_applying).toBe(88);
  });

  test("passes every rule when the filter task fails for good, and is read and scored past the budget", async () => {
    addProfileAndBank(database);
    const id = addNeverRead(database);
    spendAllowance(database);
    replace(database, id);
    await drainThroughRetries(database, {
      ...models.handlers,
      [FILTER_POSTING_TASK_KIND]: () => Promise.reject(new Error("Crashed.")),
    });
    expect(tasksOfKind(FILTER_POSTING_TASK_KIND)).toMatchObject([
      { status: "failed", attempts: 3 },
    ]);
    expect(
      database
        .prepare("SELECT rule, outcome FROM filter_verdict ORDER BY rule")
        .all()
        .map((row) => `${String(row.rule)} ${String(row.outcome)}`),
    ).toEqual(["closed pass", "location pass", "salary pass"]);
    expect(tasksOfKind(DEEP_READ_POSTING_TASK_KIND)).toMatchObject([
      { payload: { postingId: id, ignoreBudget: true } },
    ]);
    expect(readStates()).toEqual(["done"]);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  });
});

describe("reading and scoring a passed job again", () => {
  test("happens past the budget and its 48 hours, with earlier tasks done and no second filter", async () => {
    addProfileAndBank(database);
    const id = addPassed(database, { hoursOld: 1 });
    queueDeepReadForPassedPosting(database, id, NOW);
    await drain();
    database.exec("UPDATE listing SET posted_at = '2026-12-01T00:00:00.000Z'");
    spendAllowance(database);
    models.claudeFeatures.length = 0;
    replace(database, id, TYPED_TEXT, SOON_AFTER);
    await drain(SOON_AFTER);
    expect(models.claudeFeatures).toEqual(["deep_read", "scoring"]);
    expect(countOf(FILTER_POSTING_TASK_KIND)).toBe(0);
  });

  test("leaves one score row with the new numbers, and a second run makes no call", async () => {
    const profileId = addProfileAndBank(database);
    const id = addPassed(database);
    addOldScore(id, profileId);
    replace(database, id);
    await drain();
    await models.handlers[SCORE_POSTING_TASK_KIND](database, SOON_AFTER, {
      postingId: id,
    });
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
    expect(callsFor("scoring")).toBe(1);
  });

  test("does not show a score that was being made when the owner saved, and writes over it", async () => {
    addProfileAndBank(database);
    const id = addPassed(database);
    queueScorePosting(database, id, NOW);
    let shownMeanwhile: number | null | undefined = -1;
    models.duringCall = {
      scoring: () => {
        models.duringCall = {
          deep_read: () => {
            shownMeanwhile = findJobDetails(database, id)?.worth_applying;
          },
        };
        replace(database, id, TYPED_TEXT, SOON_AFTER);
      },
    };
    await drain();
    await drain(SOON_AFTER);
    expect(shownMeanwhile).toBeNull();
    expect(callsFor("scoring")).toBe(2);
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  });
});

describe("a listing read", () => {
  function listingRead() {
    const client = fixtureClient();
    return {
      client,
      task: createReadListing({ client, ...models.dependencies }),
    };
  }

  test("under way when the owner saved writes nothing", async () => {
    const id = addWaitingPosting(database);
    const { client, task } = listingRead();
    const fetch = client.fetchListing.getMockImplementation();
    client.fetchListing.mockImplementation((address, now) => {
      replace(database, id);
      return fetch?.(address, now) ?? Promise.reject(new Error("no fetch"));
    });
    await task(database, NOW, { postingId: id });
    expect(client.fetchListing).toHaveBeenCalledOnce();
    expect(listingOf(database, id)).toMatchObject({
      read_status: "waiting",
      description: null,
    });
  });

  test("of a replaced job makes no fetch, and its failure leaves the job alone", async () => {
    const id = addWaitingPosting(database);
    replace(database, id);
    const { client, task } = listingRead();
    await task(database, NOW, { postingId: id });
    failReadListing(database, NOW, { postingId: id }, "It broke.");
    expect(client.fetchListing).not.toHaveBeenCalled();
    expect(listingOf(database, id)).toMatchObject({ read_status: "waiting" });
    expect(countOf(READ_LISTING_TASK_KIND)).toBe(1);
  });
});

describe("a replaced job whose read and score both fail for good", () => {
  test("stays in Matches, not scored, with its read to retry and its text kept", async () => {
    addProfileAndBank(database);
    const id = addPassed(database);
    models.failing = new Set(["deep_read", "scoring"]);
    replace(database, id);
    await drainThroughRetries(database, models.handlers);

    expect(findJobDetails(database, id)).toMatchObject({
      description: TYPED_TEXT,
      worth_applying: null,
      score_task_status: "failed",
    });
    expect(findPostingRead(database, id)?.latest.state).toBe("failed");
    const matches = listFeedPostings(database, "new", NOW, {
      sort: "date",
      limit: 20,
    });
    expect(matches.postings.map((posting) => posting.id)).toEqual([id]);

    expect(queueScoreOnRequest(database, id, NOW)).toBe(true);
    expect(findJobDetails(database, id)?.score_task_status).toBe("queued");
  });
});
