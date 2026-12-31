import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { readWeeklyGoal, saveWeeklyGoal } from "../weekly-goal-queries.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function countRows(): number {
  const row = database
    .prepare("SELECT COUNT(*) AS total FROM weekly_goal")
    .get() as { total: number };
  return row.total;
}

describe("readWeeklyGoal", () => {
  test("returns 10 on a new database", () => {
    expect(readWeeklyGoal(database)).toBe(10);
  });

  test("returns the saved number", () => {
    saveWeeklyGoal(database, 7);

    expect(readWeeklyGoal(database)).toBe(7);
  });
});

describe("saveWeeklyGoal", () => {
  test("saving twice leaves one row with the last number", () => {
    saveWeeklyGoal(database, 7);
    saveWeeklyGoal(database, 7);

    expect(countRows()).toBe(1);
    expect(readWeeklyGoal(database)).toBe(7);

    saveWeeklyGoal(database, 12);

    expect(countRows()).toBe(1);
    expect(readWeeklyGoal(database)).toBe(12);
  });

  test("the table refuses 0, 100 and a second id", () => {
    const insert = database.prepare(
      "INSERT INTO weekly_goal (id, goal) VALUES (?, ?)",
    );

    expect(() => insert.run(1, 0)).toThrow();
    expect(() => insert.run(1, 100)).toThrow();
    expect(() => insert.run(2, 5)).toThrow();
    expect(countRows()).toBe(0);
  });
});
