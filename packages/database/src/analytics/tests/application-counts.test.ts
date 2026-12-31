import { describe, expect, test } from "vitest";
import {
  countApplicationsByDay,
  countApplicationsByWeek,
  countLiveInterviewsByDay,
  countLiveInterviewsByWeek,
  dayStartsEndingThisWeek,
  daysIntoWeek,
  weekStartsEndingNow,
} from "../application-counts.ts";
import type { ApplicationHistory } from "../application-history-queries.ts";
import { localTime, ZONES } from "./zone-times.ts";

function appliedAt(time: string): ApplicationHistory {
  return { savedJobId: 1, status: "applied", appliedAt: time, moves: [] };
}

const THIS_WEEK = ["2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"];
const NEXT_WEEK = ["2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"];

describe("weekStartsEndingNow", () => {
  test.each([
    ["UTC", "2026-12-12T23:59:00.000Z", THIS_WEEK],
    ["UTC", "2026-12-13T00:00:00.000Z", NEXT_WEEK],
    ["-05:00", "2026-12-13T04:59:00.000Z", THIS_WEEK],
    ["-05:00", "2026-12-13T05:00:00.000Z", NEXT_WEEK],
  ])(
    "gives 4 Sundays ending with this week's in %s at %s",
    (timeZone, now, sundays) => {
      expect(weekStartsEndingNow(4, new Date(now), timeZone)).toEqual(sundays);
    },
  );

  test("counts back across a year end", () => {
    expect(
      weekStartsEndingNow(3, new Date("2027-01-05T12:00:00.000Z"), "UTC"),
    ).toEqual(["2026-12-20", "2026-12-27", "2027-01-03"]);
  });
});

describe("countApplicationsByWeek", () => {
  const weekStarts = ["2026-12-06", "2026-12-13"];

  test("puts Saturday 23:59 in that week and the next Sunday 00:00 in the next, in UTC", () => {
    expect(
      countApplicationsByWeek(
        [
          appliedAt("2026-12-12T23:59:00.000Z"),
          appliedAt("2026-12-13T00:00:00.000Z"),
        ],
        weekStarts,
        "UTC",
      ),
    ).toEqual([1, 1]);
  });

  test("puts Saturday 23:59 in that week and the next Sunday 00:00 in the next, at -05:00", () => {
    expect(
      countApplicationsByWeek(
        [
          appliedAt("2026-12-13T04:59:00.000Z"),
          appliedAt("2026-12-13T05:00:00.000Z"),
          appliedAt("2026-12-13T05:01:00.000Z"),
        ],
        weekStarts,
        "-05:00",
      ),
    ).toEqual([1, 2]);
  });

  test("counts only appliedAt, not later moves to Applied", () => {
    const history: ApplicationHistory = {
      savedJobId: 1,
      status: "applied",
      appliedAt: "2026-12-08T09:00:00.000Z",
      moves: [
        {
          id: 2,
          saved_job_id: 1,
          from_status: "saved",
          to_status: "applied",
          at: "2026-12-08T09:00:00.000Z",
          recorded_at: "2026-12-08T09:00:00.000Z",
          note: null,
        },
        {
          id: 4,
          saved_job_id: 1,
          from_status: "saved",
          to_status: "applied",
          at: "2026-12-15T09:00:00.000Z",
          recorded_at: "2026-12-15T09:00:00.000Z",
          note: null,
        },
      ],
    };

    expect(countApplicationsByWeek([history], weekStarts, "UTC")).toEqual([
      1, 0,
    ]);
  });

  test("leaves out an application outside the weeks", () => {
    expect(
      countApplicationsByWeek(
        [appliedAt("2026-11-01T09:00:00.000Z")],
        weekStarts,
        "UTC",
      ),
    ).toEqual([0, 0]);
  });
});

describe("dayStartsEndingThisWeek and daysIntoWeek", () => {
  const wednesday = new Date("2026-12-09T15:00:00.000Z");

  test("name the seven days of this week and how far in today is", () => {
    expect(dayStartsEndingThisWeek(1, wednesday, "UTC")).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    expect(daysIntoWeek(wednesday, "UTC")).toBe(3);
  });

  test("count Sunday as 0 and Saturday as 6 in the time zone", () => {
    expect(daysIntoWeek(new Date("2026-12-06T00:00:00.000Z"), "UTC")).toBe(0);
    expect(daysIntoWeek(new Date("2026-12-13T04:59:00.000Z"), "-05:00")).toBe(
      6,
    );
    expect(daysIntoWeek(new Date("2026-12-13T05:00:00.000Z"), "-05:00")).toBe(
      0,
    );
  });
});

describe("countApplicationsByDay", () => {
  const wednesday = new Date("2026-12-09T15:00:00.000Z");

  test("counts by calendar day, Sunday to Saturday, in UTC", () => {
    expect(
      countApplicationsByDay(
        [
          appliedAt("2026-12-06T00:00:00.000Z"),
          appliedAt("2026-12-06T23:59:00.000Z"),
          appliedAt("2026-12-09T09:00:00.000Z"),
          appliedAt("2026-12-05T23:59:00.000Z"),
        ],
        wednesday,
        "UTC",
        1,
      ),
    ).toEqual([2, 0, 0, 1, 0, 0, 0]);
  });

  test("cuts the day at -05:00", () => {
    expect(
      countApplicationsByDay(
        [
          appliedAt("2026-12-06T04:59:00.000Z"),
          appliedAt("2026-12-06T05:00:00.000Z"),
          appliedAt("2026-12-07T05:00:00.000Z"),
        ],
        wednesday,
        "-05:00",
        1,
      ),
    ).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });

  test("gives 0 for the days after today", () => {
    expect(
      countApplicationsByDay(
        [appliedAt("2026-12-10T09:00:00.000Z")],
        wednesday,
        "UTC",
        1,
      ),
    ).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  test("counts only appliedAt, not later moves to Applied", () => {
    const history: ApplicationHistory = {
      savedJobId: 1,
      status: "applied",
      appliedAt: "2026-12-08T09:00:00.000Z",
      moves: [
        {
          id: 4,
          saved_job_id: 1,
          from_status: "saved",
          to_status: "applied",
          at: "2026-12-09T09:00:00.000Z",
          recorded_at: "2026-12-09T09:00:00.000Z",
          note: null,
        },
      ],
    };

    expect(countApplicationsByDay([history], wednesday, "UTC", 1)).toEqual([
      0, 0, 1, 0, 0, 0, 0,
    ]);
  });
});

type Move = readonly [status: string, at: string];

function withMoves(moves: readonly Move[]): ApplicationHistory {
  return {
    savedJobId: 1,
    status: "applied",
    appliedAt: "2026-11-01T09:00:00.000Z",
    moves: moves.map(([status, at], index) => ({
      id: index + 1,
      saved_job_id: 1,
      from_status: null,
      to_status: status,
      at,
      recorded_at: at,
      note: null,
    })),
  };
}

describe.each(ZONES)("live interviews in %s", (timeZone, offset) => {
  const weekStarts = ["2026-12-06", "2026-12-13", "2026-12-20"];
  const at = (wallClock: string): string => localTime(wallClock, offset);
  const byWeek = (moves: readonly Move[]): number[] =>
    countLiveInterviewsByWeek([withMoves(moves)], weekStarts, timeZone);

  test("counts a job in every week since it moved to Interviewing in an earlier week", () => {
    expect(byWeek([["interviewing", at("2026-12-01T10:00:00")]])).toEqual([
      1, 1, 1,
    ]);
  });

  test("counts a job that moved to Interviewing and left in the same week in that week only", () => {
    expect(
      byWeek([
        ["interviewing", at("2026-12-15T10:00:00")],
        ["withdrawn", at("2026-12-16T10:00:00")],
      ]),
    ).toEqual([0, 1, 0]);
  });

  test("counts a move to Interviewing on a Saturday at 23:59 in that week", () => {
    expect(byWeek([["interviewing", at("2026-12-12T23:59:00")]])).toEqual([
      1, 1, 1,
    ]);
  });

  test("counts a job that left at a Sunday at 00:00 in the week that starts then and not in the next", () => {
    expect(
      byWeek([
        ["interviewing", at("2026-12-08T10:00:00")],
        ["rejected", at("2026-12-13T00:00:00")],
      ]),
    ).toEqual([1, 1, 0]);
  });

  test("counts a job that moved at a Sunday at 00:00 in the week that starts then and not in the week before", () => {
    expect(byWeek([["interviewing", at("2026-12-13T00:00:00")]])).toEqual([
      0, 1, 1,
    ]);
  });

  test("counts a job that moved to Interviewing twice in a week once", () => {
    expect(
      byWeek([
        ["interviewing", at("2026-12-15T09:00:00")],
        ["applied", at("2026-12-15T10:00:00")],
        ["interviewing", at("2026-12-15T11:00:00")],
      ]),
    ).toEqual([0, 1, 1]);
  });

  test("does not count the weeks between two stays", () => {
    expect(
      byWeek([
        ["interviewing", at("2026-12-08T09:00:00")],
        ["applied", at("2026-12-09T09:00:00")],
        ["interviewing", at("2026-12-22T09:00:00")],
      ]),
    ).toEqual([1, 0, 1]);
  });

  test("counts jobs, not interview rounds, and ignores jobs that never interviewed", () => {
    expect(
      countLiveInterviewsByWeek(
        [
          withMoves([["interviewing", at("2026-12-08T09:00:00")]]),
          withMoves([["interviewing", at("2026-12-09T09:00:00")]]),
          withMoves([["applied", at("2026-12-09T09:00:00")]]),
        ],
        weekStarts,
        timeZone,
      ),
    ).toEqual([2, 2, 2]);
  });

  test("counts across a year end, with a Sunday in the year before", () => {
    expect(
      countLiveInterviewsByWeek(
        [
          withMoves([
            ["interviewing", at("2026-12-29T09:00:00")],
            ["rejected", at("2027-01-03T00:00:00")],
          ]),
        ],
        ["2026-12-27", "2027-01-03", "2027-01-10"],
        timeZone,
      ),
    ).toEqual([1, 1, 0]);
  });
});

describe.each(ZONES)("countLiveInterviewsByDay in %s", (timeZone, offset) => {
  const wednesday = new Date(localTime("2026-12-09T15:00:00", offset));
  const at = (wallClock: string): string => localTime(wallClock, offset);
  const byDay = (moves: readonly Move[]): number[] =>
    countLiveInterviewsByDay([withMoves(moves)], wednesday, timeZone, 1);

  test("counts a stay from the day it began, and 0 for the days after today", () => {
    expect(byDay([["interviewing", at("2026-12-08T10:00:00")]])).toEqual([
      0, 0, 1, 1, 0, 0, 0,
    ]);
  });

  test("counts a job that began in an earlier week in every day so far", () => {
    expect(byDay([["interviewing", at("2026-11-30T10:00:00")]])).toEqual([
      1, 1, 1, 1, 0, 0, 0,
    ]);
  });

  test("counts the day a job left, and a Saturday 23:59 move in that day", () => {
    expect(
      byDay([
        ["interviewing", at("2026-12-05T23:59:00")],
        ["withdrawn", at("2026-12-07T00:00:00")],
      ]),
    ).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });

  test("counts a job that moved to Interviewing twice in a day once", () => {
    expect(
      byDay([
        ["interviewing", at("2026-12-08T09:00:00")],
        ["applied", at("2026-12-08T10:00:00")],
        ["interviewing", at("2026-12-08T11:00:00")],
      ]),
    ).toEqual([0, 0, 1, 1, 0, 0, 0]);
  });

  describe("late in the week, on a Friday", () => {
    const friday = new Date(localTime("2026-12-11T15:00:00", offset));
    const byLateDay = (moves: readonly Move[]): number[] =>
      countLiveInterviewsByDay([withMoves(moves)], friday, timeZone, 1);

    test("counts a job that moved to Interviewing and left in a day in that day only", () => {
      expect(
        byLateDay([
          ["interviewing", at("2026-12-08T10:00:00")],
          ["withdrawn", at("2026-12-08T12:00:00")],
        ]),
      ).toEqual([0, 0, 1, 0, 0, 0, 0]);
    });

    test("counts a move at 00:00 of a day in that day and not the day before", () => {
      expect(byLateDay([["interviewing", at("2026-12-09T00:00:00")]])).toEqual([
        0, 0, 0, 1, 1, 1, 0,
      ]);
    });

    test("counts a move at 23:59 of a day in that day", () => {
      expect(byLateDay([["interviewing", at("2026-12-08T23:59:00")]])).toEqual([
        0, 0, 1, 1, 1, 1, 0,
      ]);
    });
  });
});
