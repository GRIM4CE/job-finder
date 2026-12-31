import { describe, expect, test } from "vitest";
import { groupByWeek, weekLabelText } from "../job-weeks";

describe("groupByWeek", () => {
  test("puts each job under its week's Sunday and keeps the order", () => {
    const jobs = [
      { title: "Saturday", at: "2026-12-19T20:00:00.000Z" },
      { title: "Sunday", at: "2026-12-13T08:00:00.000Z" },
      { title: "The Saturday before", at: "2026-12-12T20:00:00.000Z" },
      { title: "Three weeks before", at: "2026-11-18T20:00:00.000Z" },
    ];

    const weeks = groupByWeek(jobs, (job) => job.at, "UTC");

    expect(
      weeks.map(({ start, jobs: weekJobs }) => [
        start,
        weekJobs.map((job) => job.title),
      ]),
    ).toEqual([
      ["2026-12-13", ["Saturday", "Sunday"]],
      ["2026-12-06", ["The Saturday before"]],
      ["2026-11-15", ["Three weeks before"]],
    ]);
  });

  test("gives no weeks for no jobs", () => {
    expect(groupByWeek([], () => "", "UTC")).toEqual([]);
  });
});

describe("weekLabelText", () => {
  test("names the Sunday and the short date", () => {
    expect(weekLabelText("2026-12-13")).toBe("Week of Sunday, Dec 13");
  });
});
