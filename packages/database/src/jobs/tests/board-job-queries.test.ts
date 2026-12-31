import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findBoardJob,
  insertBoardJob,
  type NewBoardJob,
  settleBoardJob,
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
