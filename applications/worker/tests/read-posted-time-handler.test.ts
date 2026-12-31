import type { Database } from "@job-finder/database/database-connection";
import { saveListingRead } from "@job-finder/database/listing-queries";
import {
  queueMissingPostedTimes,
  READ_POSTED_TIME_TASK_KIND,
} from "@job-finder/database/posted-time-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { TaskRow } from "@job-finder/database/task-queries";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createReadPostedTime } from "../read-posted-time-handler.ts";
import { createSiteGap } from "../site-gap.ts";
import { runTick } from "../tick.ts";
import {
  addWaitingPosting,
  answering,
  BUILT_IN_ADDRESS,
  clientWith,
  LINKEDIN_ADDRESS,
  listingOf,
  NO_READER_ADDRESS,
  NOW,
} from "./listing-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function addReadPosting(address = LINKEDIN_ADDRESS): number {
  const postingId = addWaitingPosting(database, address);
  saveListingRead(
    database,
    postingId,
    {
      reader: "linkedin",
      isOpen: true,
      locationText: "Remote",
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: "As it was first read.",
      industry: "Software",
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  return postingId;
}

function postedTimeTasks(): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id")
    .all(READ_POSTED_TIME_TASK_KIND) as TaskRow[];
}

// Its markup is that of LinkedIn's public page, with an invented job.
function pageWithAge(age: string): string {
  return `<html><body>
    <h1 class="top-card-layout__title">Product Engineer</h1>
    <span class="posted-time-ago__text">${age}</span>
    <div class="show-more-less-html__markup">A newer description.</div>
  </body></html>`;
}

function clientAnswering(age: string) {
  return clientWith(
    { [LINKEDIN_ADDRESS]: { page: "job.html" } },
    { "job.html": pageWithAge(age) },
  );
}

describe("createReadPostedTime", () => {
  test("stores the posted time and leaves the rest of the listing as it was read", async () => {
    const postingId = addReadPosting();
    const before = listingOf(database, postingId);

    await createReadPostedTime({ client: clientAnswering("3 hours ago") })(
      database,
      NOW,
      { postingId, tries: 0 },
    );

    expect(listingOf(database, postingId)).toEqual({
      ...before,
      posted_at: hoursAfter(NOW, -3).toISOString(),
    });
  });

  test("never stores a time later than the moment the alert came", async () => {
    const postingId = addReadPosting();

    await createReadPostedTime({ client: clientAnswering("1 hour ago") })(
      database,
      hoursAfter(NOW, 100),
      { postingId, tries: 0 },
    );

    expect(listingOf(database, postingId).posted_at).toBe(NOW.toISOString());
  });

  test("asks for no page once the time is stored, and for a site no reader knows", async () => {
    const client = clientAnswering("3 hours ago");
    const run = createReadPostedTime({ client });
    const postingId = addReadPosting();
    const unknownSite = addReadPosting(NO_READER_ADDRESS);

    await run(database, NOW, { postingId, tries: 0 });
    await run(database, NOW, { postingId, tries: 0 });
    await run(database, NOW, { postingId: unknownSite, tries: 0 });

    expect(client.fetchListing).toHaveBeenCalledTimes(1);
  });

  test("tries again 1, 4 and 19 hours after a refusal, then leaves the job as it is", async () => {
    const postingId = addReadPosting();
    const run = createReadPostedTime({ client: answering() });

    for (const tries of [0, 1, 2, 3]) {
      await run(database, NOW, { postingId, tries });
    }

    expect(postedTimeTasks().map((task) => task.run_after)).toEqual(
      [1, 4, 19].map((hours) => hoursAfter(NOW, hours).toISOString()),
    );
    expect(listingOf(database, postingId).posted_at).toBeNull();
  });

  test("changes nothing for a page that is gone or gives no time", async () => {
    const postingId = addReadPosting();

    await createReadPostedTime({ client: answering({ status: 404 }) })(
      database,
      NOW,
      { postingId, tries: 0 },
    );
    await createReadPostedTime({ client: clientAnswering("") })(database, NOW, {
      postingId,
      tries: 0,
    });

    expect(postedTimeTasks()).toEqual([]);
    expect(listingOf(database, postingId).posted_at).toBeNull();
  });

  test("waits out the gap of a site that was just asked", async () => {
    addReadPosting(LINKEDIN_ADDRESS);
    addReadPosting(BUILT_IN_ADDRESS);
    queueMissingPostedTimes(database, NOW);
    const siteGap = createSiteGap(() => NOW);
    siteGap.recordAsked(LINKEDIN_ADDRESS);
    const client = answering();

    await runTick(
      database,
      NOW,
      { [READ_POSTED_TIME_TASK_KIND]: createReadPostedTime({ client }) },
      {},
      siteGap,
    );
    await runTick(
      database,
      NOW,
      { [READ_POSTED_TIME_TASK_KIND]: createReadPostedTime({ client }) },
      {},
      siteGap,
    );

    expect(client.fetchListing.mock.calls).toEqual([[BUILT_IN_ADDRESS, NOW]]);
  });
});
