import { spawnSync } from "node:child_process";
import { openDatabase } from "@job-finder/database/database-connection";
import { NO_DESCRIPTION_MESSAGE } from "@job-finder/database/listing-errors";
import {
  findOwnerListing,
  READ_OWNER_LISTING_TASK_KIND,
  saveWaitingLink,
} from "@job-finder/database/owner-listing-queries";
import { insertScore } from "@job-finder/database/score-queries";
import { claimDueTask, queueTask } from "@job-finder/database/task-queries";
import { hoursAfter } from "@job-finder/utilities/moments";
import { beforeEach, describe, expect, test } from "vitest";
import { createReadListing } from "../read-listing-handler.ts";
import { createSiteGap } from "../site-gap.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import {
  addWaitingPosting,
  dependenciesFor,
  fixtureClient,
  LINKEDIN_ADDRESS,
  NOW,
} from "./listing-state.ts";
import {
  database,
  give,
  handlersWith,
  id,
  linkTasks,
  NO_DESCRIPTION_LINK,
  STEPS,
  tick,
} from "./owner-listing-state.ts";
import {
  addPassed,
  addProfileAndBank,
  NEW_SCORE,
  replace,
  scoresOf,
  TYPED_TEXT,
} from "./replaced-state.ts";
import {
  createWorkerFolder,
  removeWorkerFolder,
  WORKER,
  workerEnvironment,
} from "./worker-process.ts";

const BROKEN = "The client is broken.";
const LOCK_RAN_OUT_MILLISECONDS = 360_000;
const GAP_MILLISECONDS = 30_000;
const MAX_ATTEMPTS = 3;
const TEST_TIMEOUT_MILLISECONDS = 40_000;

function throwingClient(change: (fetch: number) => void = () => undefined) {
  let fetches = 0;
  return {
    fetchListing: () => {
      fetches += 1;
      change(fetches);
      return Promise.reject(new Error(BROKEN));
    },
  };
}

describe("a read that does not end by itself", () => {
  function expectMissing(errorText: string): void {
    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "missing",
      url: LINKEDIN_ADDRESS,
      description: TYPED_TEXT,
      last_error: errorText,
    });
    // The job keeps its score.
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  }

  beforeEach(() => {
    replace(database, id);
    insertScore(database, {
      postingId: id,
      profileVersionId: addProfileAndBank(database),
      canDo: NEW_SCORE.can_do,
      wantIt: NEW_SCORE.want_it,
      worthApplying: NEW_SCORE.worth_applying,
      reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
      summary: undefined,
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: NOW.toISOString(),
    });
    database.exec("DELETE FROM task");
    give(LINKEDIN_ADDRESS);
  });

  test("ends as missing when its task fails for good", async () => {
    const handlers = handlersWith({ client: throwingClient() });

    for (let hour = 0; hour < MAX_ATTEMPTS; hour += 1) {
      await tick(handlers, hoursAfter(NOW, hour));
    }

    expect(linkTasks().map((task) => task.status)).toEqual(["failed"]);
    expectMissing(BROKEN);
  });

  test("still waits while its task has tries left", async () => {
    await tick(handlersWith({ client: throwingClient() }));

    expect(findOwnerListing(database, id)?.read_status).toBe("waiting");
  });

  test("ends as missing when the worker stopped partway on every try", async () => {
    let now = NOW;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      claimDueTask(database, now, [READ_OWNER_LISTING_TASK_KIND]);
      now = new Date(now.getTime() + LOCK_RAN_OUT_MILLISECONDS);
    }

    await tick(handlersWith(), now);

    expectMissing("The worker stopped while it was running this task.");
  });

  test("goes on waiting for a second link given before the first task failed for good, and reads it", async () => {
    // Given during the last try, when the first task is running.
    const client = throwingClient((fetch) => {
      if (fetch === MAX_ATTEMPTS) {
        give(NO_DESCRIPTION_LINK, hoursAfter(NOW, MAX_ATTEMPTS));
      }
    });
    for (let hour = 0; hour < MAX_ATTEMPTS; hour += 1) {
      await tick(handlersWith({ client }), hoursAfter(NOW, hour));
    }

    expect(linkTasks().map((task) => task.status)).toEqual([
      "failed",
      "queued",
    ]);
    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "waiting",
      url: NO_DESCRIPTION_LINK,
    });
    const second = fixtureClient();
    await tick(handlersWith({ client: second }), hoursAfter(NOW, MAX_ATTEMPTS));
    expect(second.fetchListing).toHaveBeenCalledWith(
      NO_DESCRIPTION_LINK,
      hoursAfter(NOW, MAX_ATTEMPTS),
    );
    expect(findOwnerListing(database, id)?.last_error).toBe(
      NO_DESCRIPTION_MESSAGE,
    );
  });
});

describe("the gap between two reads of one site", () => {
  function secondsLater(milliseconds: number): Date {
    return new Date(NOW.getTime() + milliseconds);
  }

  function gapped() {
    let clock = NOW;
    const siteGap = createSiteGap(() => clock);
    const client = fixtureClient();
    const handlers: TaskHandlers = {
      ...handlersWith({ client, siteGap }),
      read_listing: createReadListing({
        ...dependenciesFor(client),
        siteGap,
      }),
    };
    return {
      client,
      tickAt: (now: Date) => {
        clock = now;
        return runTick(database, now, handlers, STEPS, siteGap);
      },
    };
  }

  test("holds the owner's link for 30 seconds after another read of its site", async () => {
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    const { client, tickAt } = gapped();
    await tickAt(NOW);
    give(NO_DESCRIPTION_LINK);
    database.exec("DELETE FROM task WHERE kind = 'filter_posting'");

    await expect(tickAt(secondsLater(GAP_MILLISECONDS - 1))).resolves.toBe(
      "idle",
    );
    await expect(tickAt(secondsLater(GAP_MILLISECONDS))).resolves.toBe("done");
    expect(client.fetchListing).toHaveBeenCalledTimes(2);
  });

  test("holds another read of the site after the owner's link was asked for", async () => {
    give(NO_DESCRIPTION_LINK);
    const { tickAt } = gapped();
    await tickAt(NOW);
    addWaitingPosting(database, LINKEDIN_ADDRESS);

    await expect(tickAt(secondsLater(GAP_MILLISECONDS - 1))).resolves.toBe(
      "idle",
    );
    await expect(tickAt(secondsLater(GAP_MILLISECONDS))).resolves.toBe("done");
  });
});

test(
  "the real worker ends the wait of a read it stopped partway on every try",
  () => {
    const worker = createWorkerFolder();
    const seeded = openDatabase(worker.databasePath);
    const postingId = addPassed(seeded);
    seeded.exec("DELETE FROM task");
    saveWaitingLink(seeded, postingId, LINKEDIN_ADDRESS, NOW);
    // As a worker leaves a task it died in, its lock long over.
    seeded
      .prepare(
        "UPDATE task SET status = 'running', attempts = ?, locked_until = ?",
      )
      .run(MAX_ATTEMPTS, NOW.toISOString());
    seeded.close();

    const run = spawnSync(process.execPath, [WORKER, "once"], {
      env: workerEnvironment(worker),
    });

    const after = openDatabase(worker.databasePath);
    expect(findOwnerListing(after, postingId)?.read_status).toBe("missing");
    after.close();
    removeWorkerFolder(worker);
    expect(run.status).toBe(0);
  },
  TEST_TIMEOUT_MILLISECONDS,
);

test(
  "the real worker takes the owner's link right after the mail check, ahead of older work",
  () => {
    const worker = createWorkerFolder();
    const past = new Date(NOW);
    const seeded = openDatabase(worker.databasePath);
    const postingId = addPassed(seeded);
    seeded.exec("DELETE FROM task");
    queueTask(seeded, "filter_posting", { postingId }, past, past);
    queueTask(seeded, "read_listing", { postingId }, past, past);
    saveWaitingLink(seeded, postingId, LINKEDIN_ADDRESS, hoursAfter(NOW, 1));
    seeded.close();
    const once = () =>
      spawnSync(process.execPath, [WORKER, "once"], {
        env: workerEnvironment(worker),
      }).status;

    expect([once(), once()]).toEqual([0, 0]);

    const after = openDatabase(worker.databasePath);
    expect(findOwnerListing(after, postingId)?.read_status).toBe("read");
    expect(
      after
        .prepare(
          "SELECT status FROM task WHERE kind IN ('filter_posting', 'read_listing')",
        )
        .all()
        .map((row) => row.status),
    ).toEqual(["queued", "queued"]);
    after.close();
    removeWorkerFolder(worker);
  },
  TEST_TIMEOUT_MILLISECONDS,
);
