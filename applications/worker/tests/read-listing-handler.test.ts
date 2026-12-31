import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createReadListing } from "../read-listing-handler.ts";
import { runTick } from "../tick.ts";
import {
  addWaitingPosting,
  answering,
  BUILT_IN_ADDRESS,
  claudeAnswer,
  claudeStub,
  clientWith,
  dependenciesFor,
  fixtureClient,
  JOB_LISTING_ANSWER,
  LINKEDIN_ADDRESS,
  listingOf,
  NO_READER_ADDRESS,
  noReaderClient,
  NOW,
  tasksOf,
} from "./listing-state.ts";

const NOT_A_LISTING_ANSWER = { ...JOB_LISTING_ANSWER, isJobListing: false };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function run(
  client: Parameters<typeof createReadListing>[0]["client"],
  postingId: number,
  now: Date = NOW,
  claude: ReturnType<typeof claudeStub> = claudeStub(),
): Promise<void> {
  return createReadListing(dependenciesFor(client, claude))(database, now, {
    postingId,
  });
}

describe("a page a reader can read", () => {
  test("sets the listing read with the details, the reader and the time, and queues nothing", async () => {
    const postingId = addWaitingPosting(database);

    await run(fixtureClient(), postingId);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
      reader: "built_in",
      attempts: 1,
      is_open: 1,
      location_text: "Tacoma, Washington, USA",
      salary_minimum_cents: 6500,
      salary_maximum_cents: 6500,
      salary_period: "hour",
      salary_currency: "USD",
      industry: "Logistics",
      last_error: null,
      read_at: NOW.toISOString(),
    });
    expect(listingOf(database, postingId).description).toContain(
      "Harbor & Finch ships freight software.",
    );
    expect(tasksOf(database)).toHaveLength(1);
  });

  test("reads a closed listing as closed, judged by the now it is given", async () => {
    const postingId = addWaitingPosting(database);

    await run(fixtureClient(), postingId, new Date("2100-01-01T00:00:00Z"));

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
      is_open: 0,
    });
  });
});

describe("a LinkedIn page", () => {
  test("sets the listing read with the LinkedIn reader and its details", async () => {
    const postingId = addWaitingPosting(database, LINKEDIN_ADDRESS);

    await run(fixtureClient(), postingId);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
      reader: "linkedin",
      attempts: 1,
      is_open: 1,
      location_text: "United States",
      salary_minimum_cents: 14_000_000,
      salary_maximum_cents: 24_000_000,
      salary_period: "year",
      salary_currency: "USD",
      industry: "Software Development",
      last_error: null,
      read_at: NOW.toISOString(),
    });
    expect(listingOf(database, postingId).description).toContain(
      "You will own the design system.",
    );
  });

  test("with no top card, as a sign-in wall has none, goes to Claude, which finds no job listing there, so the listing is missing", async () => {
    const postingId = addWaitingPosting(database, LINKEDIN_ADDRESS);
    const client = clientWith(
      { [LINKEDIN_ADDRESS]: { page: "wall.html" } },
      { "wall.html": "<html><body><h1>Sign in</h1></body></html>" },
    );
    const claude = claudeStub(claudeAnswer(NOT_A_LISTING_ANSWER));

    await run(client, postingId, NOW, claude);

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      reader: null,
      last_error: "Claude found no job listing on the page.",
    });
  });
});

describe("a page no reader in code can read", () => {
  test("goes to Claude, and a page that is no job listing makes the listing missing at once, with the error, and queues nothing", async () => {
    const postingId = addWaitingPosting(database, NO_READER_ADDRESS);
    const claude = claudeStub(claudeAnswer(NOT_A_LISTING_ANSWER));

    await run(noReaderClient(), postingId, NOW, claude);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      reader: null,
      attempts: 1,
      last_error: "Claude found no job listing on the page.",
    });
    expect(tasksOf(database)).toHaveLength(1);
  });

  test("goes to Claude too when the Built In page has no JobPosting", async () => {
    const postingId = addWaitingPosting(database);
    const client = clientWith(
      { [BUILT_IN_ADDRESS]: { page: "plain.html" } },
      { "plain.html": "<html><body>No data.</body></html>" },
    );
    const claude = claudeStub(claudeAnswer(NOT_A_LISTING_ANSWER));

    await run(client, postingId, NOW, claude);

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      last_error: "Claude found no job listing on the page.",
    });
  });
});

describe("a gone page", () => {
  test.each([404, 410])(
    "after a %i sets the listing read and closed, with no reader",
    async (status) => {
      const postingId = addWaitingPosting(database);

      await run(answering({ status }), postingId);

      expect(listingOf(database, postingId)).toMatchObject({
        read_status: "read",
        reader: null,
        is_open: 0,
        attempts: 1,
        read_at: NOW.toISOString(),
      });
      expect(tasksOf(database)).toHaveLength(1);
    },
  );
});

describe("a posting that cannot be fetched", () => {
  test.each([null, "not an address", "ftp://files.example.com/job"])(
    "with the address %s makes the listing missing at once, with no fetch",
    async (url) => {
      const postingId = addWaitingPosting(database, url);
      const client = answering({ status: 200 });

      await run(client, postingId);

      expect(client.fetchListing).not.toHaveBeenCalled();
      expect(listingOf(database, postingId)).toMatchObject({
        read_status: "missing",
        attempts: 0,
      });
      expect(listingOf(database, postingId).last_error).toBeTypeOf("string");
    },
  );
});

describe("running twice", () => {
  test("leaves one listing, and fetches a listing that is already read no more", async () => {
    const postingId = addWaitingPosting(database);
    const client = fixtureClient();

    await run(client, postingId);
    await run(client, postingId);

    expect(client.fetchListing).toHaveBeenCalledTimes(1);
    expect(database.prepare("SELECT * FROM listing").all()).toHaveLength(1);
    expect(listingOf(database, postingId)).toMatchObject({ attempts: 1 });
  });

  test("fetches nothing for a missing listing, or one the posting does not have", async () => {
    const postingId = addWaitingPosting(database, NO_READER_ADDRESS);
    const client = noReaderClient();
    await run(
      client,
      postingId,
      NOW,
      claudeStub(claudeAnswer(NOT_A_LISTING_ANSWER)),
    );
    client.fetchListing.mockClear();

    await run(client, postingId);
    await run(client, 999);

    expect(client.fetchListing).not.toHaveBeenCalled();
  });
});

describe("a payload without a posting id", () => {
  test("throws, so the task is tried again", async () => {
    const handler = createReadListing(dependenciesFor(fixtureClient()));

    await expect(handler(database, NOW, {})).rejects.toThrow(/postingId/);
    await expect(handler(database, NOW, null)).rejects.toThrow(/postingId/);
    await expect(handler(database, NOW, { postingId: "7" })).rejects.toThrow(
      /postingId/,
    );
  });
});

describe("runTick with the handler", () => {
  test("ends a task whose page refused as done and queues the next try", async () => {
    const postingId = addWaitingPosting(database);
    const client = answering({ status: 503 });

    await runTick(database, NOW, {
      poll_mail: () => Promise.resolve(),
      read_listing: createReadListing(dependenciesFor(client)),
    });
    await runTick(database, NOW, {
      poll_mail: () => Promise.resolve(),
      read_listing: createReadListing(dependenciesFor(client)),
    });

    const tasks = tasksOf(database);
    expect(tasks.map((task) => task.status)).toEqual(["done", "queued"]);
    expect(tasks[1]?.run_after).toBe(hoursAfter(NOW, 1).toISOString());
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "waiting",
      attempts: 1,
    });
  });
});
