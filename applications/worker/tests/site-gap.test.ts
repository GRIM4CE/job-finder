import type { Database } from "@job-finder/database/database-connection";
import { queueListingRead } from "@job-finder/database/listing-queries";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { TaskRow } from "@job-finder/database/task-queries";
import { secondsAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createReadListing } from "../read-listing-handler.ts";
import { createSiteGap } from "../site-gap.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import {
  addWaitingPosting,
  BUILT_IN_ADDRESS,
  dependenciesFor,
  fixtureClient,
  LINKEDIN_ADDRESS,
  NO_READER_ADDRESS,
  NOW,
} from "./listing-state.ts";

const GAP_SECONDS = 30;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("createSiteGap", () => {
  test("holds an address for 30 seconds from the moment it was asked for", () => {
    const gap = createSiteGap(() => NOW);
    gap.recordAsked(LINKEDIN_ADDRESS);

    expect(gap.isHeld(LINKEDIN_ADDRESS, NOW)).toBe(true);
    expect(
      gap.isHeld(LINKEDIN_ADDRESS, secondsAfter(NOW, GAP_SECONDS - 1)),
    ).toBe(true);
    expect(gap.isHeld(LINKEDIN_ADDRESS, secondsAfter(NOW, GAP_SECONDS))).toBe(
      false,
    );
  });

  test("starts empty and holds a site only once a page of it was asked for", () => {
    const gap = createSiteGap();

    expect(gap.isHeld(LINKEDIN_ADDRESS, NOW)).toBe(false);
  });

  test("counts two addresses of one reader as one site, and other sites apart", () => {
    const gap = createSiteGap(() => NOW);
    gap.recordAsked(LINKEDIN_ADDRESS);

    expect(gap.isHeld("https://www.linkedin.com/jobs/view/2/", NOW)).toBe(true);
    expect(gap.isHeld(BUILT_IN_ADDRESS, NOW)).toBe(false);
  });

  test("counts the host as the site when no reader covers the address", () => {
    const gap = createSiteGap(() => NOW);
    gap.recordAsked(NO_READER_ADDRESS);

    expect(gap.isHeld("https://jobs.example.test/view/2/", NOW)).toBe(true);
    expect(gap.isHeld("https://other.example.test/view/2/", NOW)).toBe(false);
  });

  test("never holds an address that is no web address, and never starts a gap for one", () => {
    const gap = createSiteGap(() => NOW);
    gap.recordAsked("not an address");
    gap.recordAsked("mailto:jobs@example.test");

    expect(gap.isHeld("not an address", NOW)).toBe(false);
    expect(gap.isHeld("mailto:jobs@example.test", NOW)).toBe(false);
    expect(gap.isHeld(null, NOW)).toBe(false);
  });
});

// The page is asked for at askedAt, which is later than the tick's now when
// the tick spent time on the database first.
function readsAndHandlers() {
  const client = fixtureClient();
  let clock = NOW;
  const siteGap = createSiteGap(() => clock);
  const read = createReadListing({ ...dependenciesFor(client), siteGap });
  return {
    client,
    tick: (now: Date, others: TaskHandlers = {}, askedAt: Date = now) => {
      clock = askedAt;
      return runTick(
        database,
        now,
        { ...others, read_listing: read },
        {},
        siteGap,
      );
    },
  };
}

function readTasks(): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'read_listing' ORDER BY id")
    .all() as TaskRow[];
}

describe("runTick with a site gap", () => {
  test("takes the first LinkedIn read, then the Built In read, and passes over the second LinkedIn read until 30 seconds are over", async () => {
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    addWaitingPosting(database, BUILT_IN_ADDRESS);
    const { tick } = readsAndHandlers();

    await tick(NOW);
    await tick(NOW);
    const idle = await tick(NOW);
    const [, secondLinkedin] = readTasks();
    const untouched = { ...secondLinkedin };

    expect(idle).toBe("idle");
    expect(readTasks().map((task) => task.status)).toEqual([
      "done",
      "queued",
      "done",
    ]);
    expect(await tick(secondsAfter(NOW, GAP_SECONDS - 1))).toBe("idle");
    expect(readTasks()[1]).toEqual(untouched);
    expect(await tick(secondsAfter(NOW, GAP_SECONDS))).toBe("done");
    expect(readTasks()[1]).toMatchObject({ status: "done", attempts: 1 });
  });

  test("counts the gap from the moment the page was asked for, not from the start of the tick", async () => {
    const lateBySeconds = 3;
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    const { tick } = readsAndHandlers();

    await tick(NOW, {}, secondsAfter(NOW, lateBySeconds));

    expect(await tick(secondsAfter(NOW, GAP_SECONDS + lateBySeconds - 1))).toBe(
      "idle",
    );
    expect(await tick(secondsAfter(NOW, GAP_SECONDS + lateBySeconds))).toBe(
      "done",
    );
  });

  test("takes a filter task that is due while every read is held", async () => {
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    const filter = vi.fn(() => Promise.resolve());
    const { tick } = readsAndHandlers();
    await tick(NOW);

    expect(await tick(NOW, { filter_posting: filter })).toBe("done");

    expect(filter).toHaveBeenCalledTimes(1);
    expect(readTasks()[1].status).toBe("queued");
  });

  test("starts no gap for a read of a dismissed job, which asks for no page", async () => {
    const dismissedId = addWaitingPosting(database, LINKEDIN_ADDRESS);
    insertDismissedJob(database, dismissedId, NOW.toISOString());
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    const { client, tick } = readsAndHandlers();

    await tick(NOW);
    expect(client.fetchListing).not.toHaveBeenCalled();
    await tick(NOW);

    expect(client.fetchListing).toHaveBeenCalledTimes(1);
    expect(readTasks().map((task) => task.status)).toEqual(["done", "done"]);
  });

  test("never holds a read whose posting has no web address", async () => {
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    addWaitingPosting(database, null);
    const { tick } = readsAndHandlers();

    await tick(NOW);

    expect(await tick(NOW)).toBe("done");
    expect(readTasks().map((task) => task.status)).toEqual(["done", "done"]);
  });

  test("holds a read that the owner asked for with Retry, too", async () => {
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    const retried = addWaitingPosting(database, LINKEDIN_ADDRESS);
    database
      .prepare("DELETE FROM task WHERE id = (SELECT max(id) FROM task)")
      .run();
    queueListingRead(database, retried, NOW, NOW, true);
    const { tick } = readsAndHandlers();

    await tick(NOW);

    expect(await tick(NOW)).toBe("idle");
  });
});
