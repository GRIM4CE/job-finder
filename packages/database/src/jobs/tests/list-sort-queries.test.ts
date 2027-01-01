import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { readListSort, setListSort } from "../list-sort-queries.ts";
import { rowsOf } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("a list's sort", () => {
  test("is by date with no row", () => {
    expect(readListSort(database, "new")).toBe("date");
    expect(rowsOf(database, "list_sort")).toEqual([]);
  });

  test("is the one set last, for that list only", () => {
    setListSort(database, "new", "score");

    expect(readListSort(database, "new")).toBe("score");
    expect(readListSort(database, "applied")).toBe("date");

    setListSort(database, "new", "date");

    expect(readListSort(database, "new")).toBe("date");
  });

  test("setting the same sort twice leaves one row", () => {
    setListSort(database, "closed", "score");
    setListSort(database, "closed", "score");

    expect(rowsOf(database, "list_sort")).toEqual([
      { id: 1, list: "closed", sort: "score" },
    ]);
  });

  test("refuses a second row for a list and a sort other than date and score", () => {
    setListSort(database, "saved", "score");

    expect(() =>
      database
        .prepare("INSERT INTO list_sort (list, sort) VALUES ('saved', 'date')")
        .run(),
    ).toThrow();
    expect(() =>
      database
        .prepare("INSERT INTO list_sort (list, sort) VALUES ('offer', 'pay')")
        .run(),
    ).toThrow();
  });
});
