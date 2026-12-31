import { describe, expect, test } from "vitest";
import { dayColumns, monthLabels, weekColumns } from "../weekly-graph-columns";

const SUNDAYS_FROM_JUNE = [
  "2026-06-14",
  "2026-06-21",
  "2026-06-28",
  "2026-07-05",
  "2026-07-12",
  "2026-07-19",
  "2026-07-26",
  "2026-08-02",
];
const SIX_MONTH_SUNDAYS = Array.from({ length: 26 }, (_unused, index) =>
  new Date(Date.UTC(2026, 5, 28 + index * 7)).toISOString().slice(0, 10),
);

describe("monthLabels", () => {
  test("names a month under the first week whose Sunday falls in it", () => {
    expect(monthLabels(SUNDAYS_FROM_JUNE)).toEqual([
      "Jun",
      "",
      "",
      "Jul",
      "",
      "",
      "",
      "Aug",
    ]);
  });

  test("names the first month even when the next one starts a week later", () => {
    expect(monthLabels(SIX_MONTH_SUNDAYS).slice(0, 6)).toEqual([
      "Jun",
      "Jul",
      "",
      "",
      "",
      "Aug",
    ]);
  });
});

describe("weekColumns", () => {
  test("marks the weeks at the goal and the last week as current", () => {
    const columns = weekColumns({
      weekStarts: ["2026-11-23", "2026-11-30", "2026-12-07"],
      counts: [10, 3, 6],
      liveCounts: [0, 2, 1],
      rejectionCounts: [
        { rejections: 0, afterInterview: 0 },
        { rejections: 2, afterInterview: 1 },
        { rejections: 1, afterInterview: 0 },
      ],
      goal: 10,
    });

    expect(columns.map((column) => column.isAtGoal)).toEqual([
      true,
      false,
      false,
    ]);
    expect(columns.map((column) => column.isCurrent)).toEqual([
      false,
      false,
      true,
    ]);
    expect(columns.map((column) => column.liveInterviews)).toEqual([0, 2, 1]);
    expect(columns.map((column) => column.rejections)).toEqual([0, 2, 1]);
    expect(columns[1]?.accessibleName).toBe(
      "Week of Nov 30: 3 sent, 2 interviews live, 2 rejections (1 after an interview).",
    );
  });
});

describe("dayColumns", () => {
  test("labels Sunday to Saturday and marks the days after today as future", () => {
    const columns = dayColumns({
      dayStarts: [
        "2026-12-06",
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
      ],
      counts: [3, 0, 1, 0, 0, 0, 0],
      liveCounts: [0, 1, 2, 0, 0, 0, 0],
      rejectionCounts: [
        { rejections: 0, afterInterview: 0 },
        { rejections: 0, afterInterview: 0 },
        { rejections: 1, afterInterview: 1 },
        { rejections: 0, afterInterview: 0 },
        { rejections: 0, afterInterview: 0 },
        { rejections: 0, afterInterview: 0 },
        { rejections: 0, afterInterview: 0 },
      ],
      todayIndex: 2,
    });

    expect(columns.map((column) => column.label)).toEqual([
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
    ]);
    expect(columns.map((column) => column.isFuture)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(columns.map((column) => column.isCurrent)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(columns.map((column) => column.rejections)).toEqual([
      0, 0, 1, 0, 0, 0, 0,
    ]);
    expect(columns[2]?.accessibleName).toBe(
      "Tue Dec 8: 1 sent, 2 interviews live, 1 rejection (1 after an interview).",
    );
  });
});
