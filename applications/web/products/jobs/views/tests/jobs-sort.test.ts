import { describe, expect, test } from "vitest";
import { findJobsSort } from "../jobs-sort";

describe("findJobsSort", () => {
  test.each(["date", "score"])("finds %s", (value) => {
    expect(findJobsSort(value)).toBe(value);
  });

  test.each(["", "salary", "Score"])("finds no sort in %j", (value) => {
    expect(findJobsSort(value)).toBeUndefined();
  });
});
