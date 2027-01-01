import { daysBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findBoardJob,
  insertBoardJob,
  type NewBoardJob,
  queueUnsortedPosts,
  settleBoardJob,
  storeFullJob,
} from "../board-job-queries.ts";
import { boardPosting, NOW } from "./board-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

const JOB: NewBoardJob = { ...boardPosting(), boardKey: "a-board-key" };

function rowsOf(table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table}`).all();
}

describe("insertBoardJob", () => {
  test("stores a new job as waiting and queues its sort", () => {
    expect(insertBoardJob(database, JOB, NOW)).toBe(true);

    expect(findBoardJob(database, 1)).toEqual({
      id: 1,
      board: "himalayas",
      board_key: "a-board-key",
      url: JOB.url,
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      location_text: "Canada, Mexico",
      salary_minimum_cents: 16_500_000,
      salary_maximum_cents: 21_500_000,
      salary_period: "year",
      salary_currency: "USD",
      description: "Build the lesson editor.",
      posted_at: null,
      found_at: NOW.toISOString(),
      state: "waiting",
      answer: null,
    });
    expect(rowsOf("task")).toMatchObject([
      { kind: "sort_board_job", payload: '{"boardJobId":1}', status: "queued" },
    ]);
  });

  test("stores nothing for a key the board listed before, however its job ended", () => {
    insertBoardJob(database, JOB, NOW);
    settleBoardJob(database, 1, "left_out");

    expect(
      insertBoardJob(database, { ...JOB, title: "Renamed Engineer" }, NOW),
    ).toBe(false);

    expect(rowsOf("board_job")).toHaveLength(1);
    expect(rowsOf("task")).toHaveLength(1);
  });

  test("takes the same key from another board", () => {
    insertBoardJob(database, JOB, NOW);

    expect(
      insertBoardJob(database, { ...JOB, board: "company_board" }, NOW),
    ).toBe(true);
  });
});

describe("settleBoardJob", () => {
  test("ends the wait and keeps the sort's answer as JSON", () => {
    insertBoardJob(database, JOB, NOW);
    const answer = { isOpenToHome: "no", ruledOut: "Germany only.", fit: 70 };

    settleBoardJob(database, 1, "left_out", answer);

    expect(findBoardJob(database, 1)).toMatchObject({
      state: "left_out",
      answer: JSON.stringify(answer),
    });
  });

  test("leaves the answer empty when there was none", () => {
    insertBoardJob(database, JOB, NOW);

    settleBoardJob(database, 1, "added");

    expect(findBoardJob(database, 1)).toMatchObject({
      state: "added",
      answer: null,
    });
  });
});

describe("queueUnsortedPosts", () => {
  const SINCE = daysBefore(NOW, 7);
  const POST: NewBoardJob = {
    ...JOB,
    board: "hacker_news",
    postedAt: daysBefore(NOW, 1).toISOString(),
  };

  // The post's own sort has ended, as it has for one left unsorted.
  function addPost(overrides: Partial<NewBoardJob> = {}): void {
    insertBoardJob(database, { ...POST, ...overrides }, NOW);
    database.exec("UPDATE task SET status = 'done'");
  }

  function queuedSorts(): unknown[] {
    return database
      .prepare("SELECT payload FROM task WHERE status = 'queued'")
      .all()
      .map((row) => row.payload);
  }

  test.each(["waiting", "failed"] as const)(
    "queues one new sort for a post that is %s, and sets it to waiting",
    (state) => {
      addPost();
      database.prepare("UPDATE board_job SET state = ?").run(state);

      queueUnsortedPosts(database, SINCE, NOW);
      queueUnsortedPosts(database, SINCE, NOW);

      expect(queuedSorts()).toEqual(['{"boardJobId":1}']);
      expect(findBoardJob(database, 1)?.state).toBe("waiting");
    },
  );

  test.each(["added", "left_out"] as const)(
    "leaves a post that is %s",
    (state) => {
      addPost();
      settleBoardJob(database, 1, state);

      queueUnsortedPosts(database, SINCE, NOW);

      expect(queuedSorts()).toEqual([]);
      expect(findBoardJob(database, 1)?.state).toBe(state);
    },
  );

  test.each(["queued", "running"])(
    "queues none for a post whose sort is %s",
    (status) => {
      insertBoardJob(database, POST, NOW);
      database.prepare("UPDATE task SET status = ?").run(status);

      queueUnsortedPosts(database, SINCE, NOW);

      expect(rowsOf("task")).toHaveLength(1);
    },
  );

  test.each([
    [
      "written before the moment",
      { postedAt: daysBefore(NOW, 8).toISOString() },
    ],
    ["of another board", { board: "himalayas" as const }],
  ])("leaves a job %s", (_what, overrides) => {
    addPost(overrides);

    queueUnsortedPosts(database, SINCE, NOW);

    expect(queuedSorts()).toEqual([]);
  });
});

describe("storeFullJob", () => {
  const listed: NewBoardJob = {
    board: "company_board",
    boardKey: "https://jobs.example.com/maple-learning/1",
    url: "https://jobs.example.com/maple-learning/1",
    title: "Frontend Engineer",
    company: "maplelearning",
    locationText: "Remote",
    salary: undefined,
    description: undefined,
    postedAt: undefined,
  };

  test("writes the full job over the stored one and leaves its key, link and state", () => {
    insertBoardJob(database, listed, NOW);
    insertBoardJob(database, JOB, NOW);
    const other = findBoardJob(database, 2);

    storeFullJob(database, 1, {
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      locationText: "Austin, Texas (hybrid)",
      salary: {
        minimumCents: 16_500_000,
        maximumCents: 21_500_000,
        period: "year",
        currency: "USD",
      },
      description: "Build the lesson editor.",
      postedAt: "2026-12-09T08:00:00.000Z",
    });

    expect(findBoardJob(database, 1)).toMatchObject({
      board_key: listed.boardKey,
      url: listed.url,
      state: "waiting",
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      location_text: "Austin, Texas (hybrid)",
      salary_minimum_cents: 16_500_000,
      salary_maximum_cents: 21_500_000,
      salary_period: "year",
      salary_currency: "USD",
      description: "Build the lesson editor.",
      posted_at: "2026-12-09T08:00:00.000Z",
    });
    expect(findBoardJob(database, 2)).toEqual(other);
  });

  test("empties what the full job lacks", () => {
    insertBoardJob(database, listed, NOW);

    storeFullJob(database, 1, {
      title: "Frontend Engineer",
      company: "Maplelearning",
      locationText: undefined,
      salary: undefined,
      description: "Build the lesson editor.",
      postedAt: undefined,
    });

    expect(findBoardJob(database, 1)).toMatchObject({
      location_text: null,
      salary_minimum_cents: null,
      salary_currency: null,
      posted_at: null,
    });
  });
});
