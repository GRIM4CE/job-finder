import {
  findBoardJob,
  insertBoardJob,
  type NewBoardJob,
} from "@job-finder/database/board-job-queries";
import { createFakeCompanyBoardClient } from "@job-finder/company-board-client/fake-company-board-client";
import type { Database } from "@job-finder/database/database-connection";
import { insertPosting } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createSortBoardJob,
  failSortBoardJob,
} from "../sort-board-job-handler.ts";
import { runTick } from "../tick.ts";
import { addPerson, boardClient, guidOf, NOW } from "./board-state.ts";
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
const UNFIT = { isOpenToHome: "no", ruledOut: "Germany only.", fit: 90 };
const JOB: NewBoardJob = {
  board: "himalayas",
  boardKey: guidOf("engineer"),
  url: `${guidOf("engineer")}?utm_source=api`,
  title: "Senior Frontend Engineer",
  company: "Maple Learning",
  locationText: "Canada, Mexico",
  salary: {
    minimumCents: 16_500_000,
    maximumCents: 21_500_000,
    period: "year",
    currency: "USD",
  },
  description: "Build the lesson editor.",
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
  insertBoardJob(database, JOB, NOW);
}

function tick(
  claude = claudeStub(claudeAnswer(SORT)),
  client = boardClient(),
  now: Date = NOW,
) {
  return runTick(
    database,
    now,
    {
      sort_board_job: createSortBoardJob({
        himalayasClient: client,
        companyBoardClient: createFakeCompanyBoardClient(undefined),
        createClaudeClient: claude.createClaudeClient,
        dailyCapDollars: DAILY_CAP_DOLLARS,
      }),
    },
    { sort_board_job: failSortBoardJob },
  );
}

function rowsOf(table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table}`).all();
}

function stored() {
  const job = findBoardJob(database, 1);
  return { state: job?.state, answer: job?.answer };
}

describe("the sort of a job from a board", () => {
  test("adds a job sorted in as a posting, with its answer", async () => {
    addPerson(database);
    queueJob();

    await tick();

    expect(stored()).toEqual({ state: "added", answer: JSON.stringify(SORT) });
    expect(rowsOf("posting")).toMatchObject([
      { board: "himalayas", url: JOB.url, first_seen_at: NOW.toISOString() },
    ]);
    expect(rowsOf("listing")).toMatchObject([
      {
        read_status: "read",
        reader: null,
        location_text: "Canada, Mexico",
        salary_maximum_cents: 21_500_000,
        description: "Build the lesson editor.",
      },
    ]);
    expect(modelCalls(database)).toMatchObject([
      { feature: "board_sorting", model: "claude-haiku-5-5" },
    ]);
  });

  test("leaves out a job that is not sorted in, with its answer", async () => {
    addPerson(database);
    queueJob();

    await tick(claudeStub(claudeAnswer(UNFIT)));

    expect(stored()).toEqual({
      state: "left_out",
      answer: JSON.stringify(UNFIT),
    });
    expect(rowsOf("posting")).toEqual([]);
  });

  test("leaves out a job the app has by now, with no call", async () => {
    addPerson(database);
    queueJob();
    insertPosting(database, {
      canonicalKey: "maple learning|senior frontend engineer",
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      location: undefined,
      url: "https://jobs.example.com/from-an-alert",
      firstSeenAt: NOW.toISOString(),
      lastSeenAt: NOW.toISOString(),
    });
    const claude = claudeStub();
    const client = boardClient();

    await tick(claude, client);

    expect(stored()).toEqual({ state: "left_out", answer: null });
    expect(claude.create).not.toHaveBeenCalled();
    expect(client.isJobClosed).not.toHaveBeenCalled();
  });

  test("keeps a job waiting, with no call, when there are no picks to sort it by", async () => {
    queueJob();
    const claude = claudeStub();
    const client = boardClient();

    expect(await tick(claude, client)).toBe("done");

    expect(stored()).toEqual({ state: "waiting", answer: null });
    expect(claude.create).not.toHaveBeenCalled();
    expect(client.isJobClosed).not.toHaveBeenCalled();
  });

  test("leaves out a job whose page is gone, before any model", async () => {
    addPerson(database);
    queueJob();
    const claude = claudeStub();
    const client = boardClient({ closed: [guidOf("engineer")] });

    await tick(claude, client);

    expect(stored()).toEqual({ state: "left_out", answer: null });
    expect(client.isJobClosed).toHaveBeenCalledExactlyOnceWith(
      guidOf("engineer"),
    );
    expect(claude.create).not.toHaveBeenCalled();
  });

  test("adds a job unsorted when the month's budget is spent", async () => {
    addPerson(database);
    queueJob();
    spend(database, ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub();

    await tick(claude);

    expect(stored()).toEqual({ state: "added", answer: null });
    expect(rowsOf("posting")).toHaveLength(1);
    expect(claude.create).not.toHaveBeenCalled();
  });

  test("does nothing for a job that no longer waits", async () => {
    addPerson(database);
    queueJob();
    database.exec("UPDATE board_job SET state = 'left_out'");
    const claude = claudeStub();

    await tick(claude);

    expect(claude.create).not.toHaveBeenCalled();
    expect(rowsOf("posting")).toEqual([]);
  });

  test("adds a job unsorted after the third answer that cannot be used", async () => {
    addPerson(database);
    queueJob();
    const unusable = claudeAnswer({ isOpenToHome: "perhaps" });
    const claude = claudeStub(unusable, unusable, unusable);

    await tick(claude);
    await tick(claude, boardClient(), minutesAfter(NOW, 1));
    expect(stored()).toEqual({ state: "waiting", answer: null });

    await tick(claude, boardClient(), minutesAfter(NOW, 2));

    expect(stored()).toEqual({ state: "added", answer: null });
    expect(rowsOf("posting")).toHaveLength(1);
    expect(claude.create).toHaveBeenCalledTimes(3);
  });

  test("leaves out a job after its last failed try when the app has it by then", async () => {
    addPerson(database);
    queueJob();
    const failure = new Error("Anthropic is down.");
    const claude = claudeStub(failure, failure, failure);
    await tick(claude);
    await tick(claude, boardClient(), minutesAfter(NOW, 1));
    insertPosting(database, {
      canonicalKey: "maple learning|senior frontend engineer",
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      location: undefined,
      url: undefined,
      firstSeenAt: NOW.toISOString(),
      lastSeenAt: NOW.toISOString(),
    });

    failSortBoardJob(database, NOW, { boardJobId: 1 });

    expect(stored()).toEqual({ state: "left_out", answer: null });
    expect(rowsOf("posting")).toHaveLength(1);
  });

  test("marks a job with no description failed after its last try", () => {
    insertBoardJob(database, { ...JOB, description: undefined }, NOW);

    failSortBoardJob(database, NOW, { boardJobId: 1 });

    expect(stored()).toEqual({ state: "failed", answer: null });
  });
});
