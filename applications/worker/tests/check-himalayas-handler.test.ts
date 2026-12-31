import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertPosting } from "@job-finder/database/posting-queries";
import { settleBoardJob } from "@job-finder/database/board-job-queries";
import { queueTask } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createCheckHimalayas } from "../check-himalayas-handler.ts";
import { runTick } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import {
  addPerson,
  addProfile,
  answeredJob,
  boardClient,
  boardJobs,
  guidOf,
  NOW,
  PICKS,
  secondsDaysAgo,
} from "./board-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

async function check(
  client: ReturnType<typeof boardClient>,
  now: Date = NOW,
): Promise<void> {
  await createCheckHimalayas({ himalayasClient: client })(database, now);
}

function storedKeys(): unknown[] {
  return boardJobs(database).map((job) => job.board_key);
}

function addAlertPosting(): number {
  return insertPosting(database, {
    canonicalKey: "maple learning|senior frontend engineer",
    title: "Senior Frontend Engineer",
    company: "Maple Learning",
    location: undefined,
    url: "https://jobs.example.com/from-an-alert",
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  }).id;
}

function checkTasks(): unknown[] {
  return database
    .prepare(
      "SELECT status, attempts, run_after, last_error FROM task WHERE kind = 'check_himalayas' ORDER BY id",
    )
    .all()
    .map((row) => ({ ...row }));
}

function tickCheck(client: ReturnType<typeof boardClient>, now: Date) {
  return runTick(database, now, {
    check_himalayas: createCheckHimalayas({ himalayasClient: client }),
  });
}

describe("a check of Himalayas", () => {
  test("searches the roles and then the technologies, from the home country", async () => {
    addPerson(database);
    const client = boardClient();

    await check(client);

    expect(client.searchJobs.mock.calls.map(([search]) => search)).toEqual([
      { query: "Frontend", country: "US", page: 1 },
      { query: "React", country: "US", page: 1 },
    ]);
  });

  test("names no country when the bank has none", async () => {
    addProfile(database);
    storeBank(database, { city: "", region: "", countryCode: "" });
    const client = boardClient();

    await check(client);

    expect(client.searchJobs.mock.calls[0]?.[0].country).toBeUndefined();
  });

  test.each([
    ["no profile", () => storeBank(database)],
    [
      "a profile with no picks",
      () => {
        storeBank(database);
        addProfile(database, null);
      },
    ],
    [
      "both lists empty",
      () => {
        storeBank(database);
        addProfile(database, {
          ...PICKS,
          rolesWanted: [],
          technologiesWanted: [],
        });
      },
    ],
    ["no copy of the resume bank", () => addProfile(database)],
  ])("asks nothing with %s", async (_what, seed) => {
    seed();
    const client = boardClient({ jobs: [answeredJob("engineer")] });

    await check(client);

    expect(client.searchJobs).not.toHaveBeenCalled();
    expect(boardJobs(database)).toEqual([]);
  });

  test("stores a wanted job as waiting, to be sorted", async () => {
    addPerson(database);

    await check(boardClient({ jobs: [answeredJob("engineer")] }));

    expect(boardJobs(database)).toEqual([
      expect.objectContaining({
        board: "himalayas",
        board_key: guidOf("engineer"),
        url: `${guidOf("engineer")}?utm_source=api`,
        title: "Senior Frontend Engineer",
        company: "Maple Learning",
        location_text: "Worldwide",
        salary_minimum_cents: 16_500_000,
        salary_maximum_cents: 21_500_000,
        salary_period: "year",
        salary_currency: "USD",
        description: "Build the lesson editor.",
        posted_at: null,
        found_at: NOW.toISOString(),
        state: "waiting",
      }),
    ]);
    expect(
      database
        .prepare("SELECT payload FROM task WHERE kind = 'sort_board_job'")
        .all(),
    ).toEqual([expect.objectContaining({ payload: '{"boardJobId":1}' })]);
  });

  test.each([
    ["was last updated 8 days ago", { pubDate: secondsDaysAgo(8) }],
    ["has expired", { expiryDate: secondsDaysAgo(1) }],
    ["is volunteer work", { employmentType: "Volunteer" }],
    ["has a title that is not wanted", { title: "Backend Software Engineer" }],
    ["pays below the minimum", { minSalary: 100_000, maxSalary: 149_000 }],
  ])("drops a job that %s, and stores nothing of it", async (_what, fields) => {
    addPerson(database);
    const jobs = [
      answeredJob("dropped", { companyName: "Cobalt Kitchen", ...fields }),
      answeredJob("kept"),
    ];

    await check(boardClient({ jobs }));

    expect(storedKeys()).toEqual([guidOf("kept")]);
  });

  test.each([
    ["is on Search from an alert", () => addAlertPosting()],
    [
      "the owner dismissed",
      () => insertDismissedJob(database, addAlertPosting(), NOW.toISOString()),
    ],
  ])("drops a job that %s", async (_what, seed) => {
    addPerson(database);
    seed();

    await check(boardClient({ jobs: [answeredJob("engineer")] }));

    expect(boardJobs(database)).toEqual([]);
  });

  test.each(["left_out", "added"] as const)(
    "does not sort a job again that it listed before and that was %s",
    async (state) => {
      addPerson(database);
      const client = boardClient({ jobs: [answeredJob("engineer")] });
      await check(client);
      settleBoardJob(database, 1, state);
      database.exec("DELETE FROM task WHERE kind = 'sort_board_job'");

      await check(client);

      expect(boardJobs(database)).toHaveLength(1);
      expect(
        database
          .prepare("SELECT 1 FROM task WHERE kind = 'sort_board_job'")
          .all(),
      ).toEqual([]);
    },
  );
});

describe("the check in the worker's tick", () => {
  test("keeps what it found when a search fails, and is tried again a minute later", async () => {
    addPerson(database);
    const client = boardClient({
      jobs: [answeredJob("engineer")],
      failing: "React",
    });

    await tickCheck(client, NOW);

    expect(storedKeys()).toEqual([guidOf("engineer")]);
    expect(checkTasks()).toEqual([
      {
        status: "queued",
        attempts: 1,
        run_after: minutesAfter(NOW, 1).toISOString(),
        last_error: "Himalayas is down.",
      },
    ]);
  });

  test("runs the next check 4 hours after a done one", async () => {
    addPerson(database);
    const client = boardClient();
    await tickCheck(client, NOW);

    await tickCheck(client, minutesAfter(NOW, 1));

    expect(checkTasks()).toEqual([
      expect.objectContaining({ status: "done" }),
      expect.objectContaining({
        status: "queued",
        run_after: minutesAfter(NOW, 240).toISOString(),
      }),
    ]);
  });

  test("is not scheduled by a worker that does not handle it", async () => {
    queueTask(database, "another_kind", {}, NOW, NOW);

    await runTick(database, NOW, { another_kind: () => Promise.resolve() });

    expect(checkTasks()).toEqual([]);
  });
});
