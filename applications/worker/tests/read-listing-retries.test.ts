import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { listUnverifiedPostings } from "@job-finder/database/unverified-posting-queries";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createReadListing } from "../read-listing-handler.ts";
import {
  addWaitingPosting,
  answering,
  dependenciesFor,
  listingOf,
  NOW,
  tasksOf,
} from "./listing-state.ts";

const ONE_HOUR = 1;
const FOUR_HOURS = 4;
const NINETEEN_HOURS = 19;
const DAY_HOURS = 24;
const SECONDS_PER_HOUR = 3600;

let database: Database;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = addWaitingPosting(database);
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function tryAt(now: Date, status: number, retryAfter?: string): Promise<void> {
  return createReadListing(dependenciesFor(answering({ status, retryAfter })))(
    database,
    now,
    { postingId },
  );
}

function lastTask() {
  return tasksOf(database).at(-1);
}

describe("a refusal", () => {
  test("after the 1st, 2nd and 3rd try keeps the listing waiting and queues the next try 1, 4 and 19 hours on", async () => {
    await tryAt(NOW, 503);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "waiting",
      attempts: 1,
      last_error: "The site answered 503.",
    });
    expect(lastTask()?.run_after).toBe(hoursAfter(NOW, ONE_HOUR).toISOString());
    expect(listUnverifiedPostings(database, NOW, 10)).toMatchObject([
      { id: postingId, read_status: "waiting", read_task_status: "queued" },
    ]);

    const second = hoursAfter(NOW, ONE_HOUR);
    await tryAt(second, 429);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "waiting",
      attempts: 2,
    });
    expect(lastTask()?.run_after).toBe(
      hoursAfter(second, FOUR_HOURS).toISOString(),
    );

    const third = hoursAfter(second, FOUR_HOURS);
    await tryAt(third, 500);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "waiting",
      attempts: 3,
    });
    expect(lastTask()?.run_after).toBe(
      hoursAfter(third, NINETEEN_HOURS).toISOString(),
    );
    expect(tasksOf(database)).toHaveLength(4);
  });

  test("after the 4th try makes the listing missing, with attempts 4 and the error, and queues nothing", async () => {
    let now = NOW;
    for (const hours of [ONE_HOUR, FOUR_HOURS, NINETEEN_HOURS]) {
      await tryAt(now, 503);
      now = hoursAfter(now, hours);
    }

    await tryAt(now, 503);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      attempts: 4,
      last_error: "The site answered 503.",
    });
    expect(tasksOf(database)).toHaveLength(4);
    expect(listUnverifiedPostings(database, NOW, 10)).toMatchObject([
      { id: postingId, read_status: "missing" },
    ]);
  });

  test("counts from the handler's own now", async () => {
    const later = new Date("2026-12-20T08:15:00.000Z");

    await tryAt(later, 503);

    expect(lastTask()?.run_after).toBe(
      hoursAfter(later, ONE_HOUR).toISOString(),
    );
  });
});

describe("a refusal that asks to be tried later", () => {
  test("queues the next try at the time asked when that is later than the wait", async () => {
    await tryAt(NOW, 429, String(3 * SECONDS_PER_HOUR));

    expect(lastTask()?.run_after).toBe(hoursAfter(NOW, 3).toISOString());
  });

  test("keeps the wait when the time asked is sooner", async () => {
    await tryAt(NOW, 429, "60");

    expect(lastTask()?.run_after).toBe(hoursAfter(NOW, ONE_HOUR).toISOString());
  });

  test("never queues the next try more than 24 hours on", async () => {
    await tryAt(NOW, 429, String(100 * SECONDS_PER_HOUR));

    expect(lastTask()?.run_after).toBe(
      hoursAfter(NOW, DAY_HOURS).toISOString(),
    );
  });

  test("reads a time asked in an HTTP date", async () => {
    await tryAt(NOW, 503, "Fri, 11 Dec 2026 18:00:00 GMT");

    expect(lastTask()?.run_after).toBe("2026-12-11T18:00:00.000Z");
  });
});
