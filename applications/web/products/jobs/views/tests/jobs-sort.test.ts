import { describe, expect, test } from "vitest";
import { readJobsSort } from "../jobs-sort";

describe("readJobsSort", () => {
  test.each([
    ["score", "score"],
    ["date", "date"],
    [undefined, "date"],
    ["salary", "date"],
    [["score", "score"], "date"],
  ])("reads %j as %s", (value, sort) => {
    expect(readJobsSort(value)).toBe(sort);
  });
});
