import {
  findBoardJob,
  insertBoardJob,
  type NewBoardJob,
} from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createSortBoardJob,
  failSortBoardJob,
} from "../sort-board-job-handler.ts";
import { runTick } from "../tick.ts";
import { addPerson, boardClient, NOW } from "./board-state.ts";
import {
  companyClient,
  FULL_JOB,
  insertKnownPosting,
  linkOf,
} from "./company-board-state.ts";
import {
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  modelCalls,
  spend,
} from "./listing-state.ts";

// The allowance on 10 December at a daily cap of $5 is $50.
const ALLOWANCE_MICRODOLLARS = 50_000_000;
const SORT = { isOpenToHome: "yes", ruledOut: "", fit: 80 };
// As the check stores it: the collection's short code and no text.
const LISTED: NewBoardJob = {
  board: "company_board",
  boardKey: linkOf(1),
  url: linkOf(1),
  title: "Frontend Engineer",
  company: "maplelearning",
  locationText: "Remote",
  salary: undefined,
  description: undefined,
  postedAt: undefined,
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function queueJob(): void {
  insertBoardJob(database, LISTED, NOW);
}

function tick(
  client: ReturnType<typeof companyClient>,
  claude = claudeStub(claudeAnswer(SORT)),
  now: Date = NOW,
) {
  return runTick(
    database,
    now,
    {
      sort_board_job: createSortBoardJob({
        himalayasClient: boardClient(),
        companyBoardClient: client,
        createClaudeClient: claude.createClaudeClient,
        dailyCapDollars: DAILY_CAP_DOLLARS,
      }),
    },
    { sort_board_job: failSortBoardJob },
  );
}

async function tickThreeTimes(
  client: ReturnType<typeof companyClient>,
  claude: ReturnType<typeof claudeStub>,
): Promise<void> {
  for (const minutes of [0, 1, 2]) {
    await tick(client, claude, minutesAfter(NOW, minutes));
  }
}

function rowsOf(table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table}`).all();
}

function storedJob() {
  return findBoardJob(database, 1);
}

// What Search shows.
function shownOnSearch() {
  return listFeedPostings(database, "new", NOW, { limit: 10 });
}

describe("the sort of a job from a company's board, in the worker's tick", () => {
  test("reads the job from its board, stores it over the collection's and adds it", async () => {
    addPerson(database);
    queueJob();
    const client = companyClient();

    await tick(client);

    expect(client.readJob).toHaveBeenCalledExactlyOnceWith({
      url: linkOf(1),
      title: "Frontend Engineer",
      company: "maplelearning",
      locationText: "Remote",
    });
    expect(storedJob()).toMatchObject({
      state: "added",
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      location_text: "Austin, Texas (remote)",
      salary_maximum_cents: 21_500_000,
      description: "Build the lesson editor.",
      posted_at: FULL_JOB.postedAt,
    });
    expect(rowsOf("posting")).toMatchObject([
      {
        board: "company_board",
        url: linkOf(1),
        title: "Senior Frontend Engineer",
        company: "Maple Learning",
        first_seen_at: NOW.toISOString(),
      },
    ]);
    expect(rowsOf("listing")).toMatchObject([
      {
        read_status: "read",
        location_text: "Austin, Texas (remote)",
        posted_at: FULL_JOB.postedAt,
        description: "Build the lesson editor.",
      },
    ]);
    expect(modelCalls(database)).toMatchObject([{ feature: "board_sorting" }]);
  });

  test("leaves out a job the app has under the company's own name, with no model call", async () => {
    addPerson(database);
    insertKnownPosting(database);
    queueJob();
    const claude = claudeStub();

    await tick(companyClient(), claude);

    expect(storedJob()?.state).toBe("left_out");
    expect(rowsOf("posting")).toHaveLength(1);
    expect(claude.create).not.toHaveBeenCalled();
  });

  test.each([
    ["is gone", "gone" as const],
    ["has an unwanted title", { ...FULL_JOB, title: "Backend Engineer" }],
    [
      "is paid too little",
      {
        ...FULL_JOB,
        salary: {
          minimumCents: 8_000_000,
          maximumCents: 9_000_000,
          period: "year" as const,
          currency: "USD",
        },
      },
    ],
  ])(
    "leaves out a job that %s on its board, with no model call",
    async (_what, job) => {
      addPerson(database);
      queueJob();
      const claude = claudeStub();

      expect(await tick(companyClient({ job }), claude)).toBe("done");

      expect(storedJob()?.state).toBe("left_out");
      expect(rowsOf("posting")).toEqual([]);
      expect(claude.create).not.toHaveBeenCalled();
    },
  );

  test("waits, with the board not asked, when there are no picks to sort it by", async () => {
    queueJob();
    const client = companyClient();

    expect(await tick(client)).toBe("done");

    expect(storedJob()?.state).toBe("waiting");
    expect(client.readJob).not.toHaveBeenCalled();
  });

  test("fails a job whose board fails three times, which is not added and changes nothing on Search", async () => {
    addPerson(database);
    insertKnownPosting(database);
    const before = shownOnSearch();
    queueJob();
    const client = companyClient({
      job: new Error("A company's board answered with status 503 and no job."),
    });
    const claude = claudeStub();

    await tickThreeTimes(client, claude);

    expect(client.readJob).toHaveBeenCalledTimes(3);
    expect(storedJob()).toMatchObject({ state: "failed", description: null });
    expect(shownOnSearch()).toEqual(before);
    expect(rowsOf("posting")).toHaveLength(1);
    expect(claude.create).not.toHaveBeenCalled();
    expect(rowsOf("task WHERE kind = 'sort_board_job'")).toMatchObject([
      { status: "failed", attempts: 3 },
    ]);
  });

  test("adds a job unsorted after the third failed sort, after one request to its board", async () => {
    addPerson(database);
    queueJob();
    const client = companyClient();
    const failure = new Error("Anthropic is down.");
    const claude = claudeStub(failure, failure, failure);

    await tickThreeTimes(client, claude);

    expect(client.readJob).toHaveBeenCalledTimes(1);
    expect(claude.create).toHaveBeenCalledTimes(3);
    expect(storedJob()).toMatchObject({ state: "added", answer: null });
    expect(rowsOf("posting")).toMatchObject([{ company: "Maple Learning" }]);
  });

  test("adds a job unsorted when the month's budget is spent", async () => {
    addPerson(database);
    queueJob();
    spend(database, ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub();

    await tick(companyClient(), claude);

    expect(storedJob()).toMatchObject({ state: "added", answer: null });
    expect(rowsOf("posting")).toHaveLength(1);
    expect(claude.create).not.toHaveBeenCalled();
  });
});
