import { describe, expect, test } from "vitest";
import {
  countRejectionsByDay,
  countRejectionsByWeek,
} from "../application-counts.ts";
import type { ApplicationHistory } from "../application-history-queries.ts";
import { localTime, ZONES } from "./zone-times.ts";

type Rejection = readonly [from: string, at: string];

function rejectedFrom(moves: readonly Rejection[]): ApplicationHistory {
  return {
    savedJobId: 1,
    status: "rejected",
    appliedAt: "2026-11-01T09:00:00.000Z",
    moves: moves.map(([from, at], index) => ({
      id: index + 1,
      saved_job_id: 1,
      from_status: from,
      to_status: "rejected",
      at,
      recorded_at: at,
      note: null,
    })),
  };
}

describe.each(ZONES)("countRejectionsByWeek in %s", (timeZone, offset) => {
  const weekStarts = ["2026-12-06", "2026-12-13"];
  const at = (wallClock: string): string => localTime(wallClock, offset);
  const byWeek = (moves: readonly Rejection[]) =>
    countRejectionsByWeek([rejectedFrom(moves)], weekStarts, timeZone);

  test("counts a move from Interviewing as a rejection after an interview", () => {
    expect(byWeek([["interviewing", at("2026-12-09T10:00:00")]])).toEqual([
      { rejections: 1, afterInterview: 1 },
      { rejections: 0, afterInterview: 0 },
    ]);
  });

  test("counts a move from Applied as a rejection only", () => {
    expect(byWeek([["applied", at("2026-12-09T10:00:00")]])).toEqual([
      { rejections: 1, afterInterview: 0 },
      { rejections: 0, afterInterview: 0 },
    ]);
  });

  test("puts Saturday 23:59 in that week and Sunday 00:00 in the next", () => {
    expect(
      byWeek([
        ["applied", at("2026-12-12T23:59:00")],
        ["applied", at("2026-12-13T00:00:00")],
      ]),
    ).toEqual([
      { rejections: 1, afterInterview: 0 },
      { rejections: 1, afterInterview: 0 },
    ]);
  });

  test("puts a move at the week's own Sunday 00:00 in it, not the week before", () => {
    expect(byWeek([["applied", at("2026-12-06T00:00:00")]])).toEqual([
      { rejections: 1, afterInterview: 0 },
      { rejections: 0, afterInterview: 0 },
    ]);
  });

  test("counts a job rejected twice in a week twice", () => {
    expect(
      byWeek([
        ["interviewing", at("2026-12-08T10:00:00")],
        ["applied", at("2026-12-10T10:00:00")],
      ]),
    ).toEqual([
      { rejections: 2, afterInterview: 1 },
      { rejections: 0, afterInterview: 0 },
    ]);
  });

  test("counts the rejections of every job and ignores weeks not asked for", () => {
    expect(
      countRejectionsByWeek(
        [
          rejectedFrom([["applied", at("2026-12-08T10:00:00")]]),
          rejectedFrom([
            ["interviewing", at("2026-12-09T10:00:00")],
            ["applied", at("2026-11-30T10:00:00")],
          ]),
        ],
        weekStarts,
        timeZone,
      ),
    ).toEqual([
      { rejections: 2, afterInterview: 1 },
      { rejections: 0, afterInterview: 0 },
    ]);
  });

  test("ignores moves to other statuses", () => {
    const withdrawn = rejectedFrom([["applied", at("2026-12-09T10:00:00")]]);
    expect(
      countRejectionsByWeek(
        [
          {
            ...withdrawn,
            moves: withdrawn.moves.map((move) => ({
              ...move,
              to_status: "withdrawn",
            })),
          },
        ],
        weekStarts,
        timeZone,
      ),
    ).toEqual([
      { rejections: 0, afterInterview: 0 },
      { rejections: 0, afterInterview: 0 },
    ]);
  });

  test("cuts a week that starts in the previous year", () => {
    expect(
      countRejectionsByWeek(
        [
          rejectedFrom([
            ["applied", at("2027-01-02T23:59:00")],
            ["interviewing", at("2027-01-03T00:00:00")],
          ]),
        ],
        ["2026-12-27", "2027-01-03"],
        timeZone,
      ),
    ).toEqual([
      { rejections: 1, afterInterview: 0 },
      { rejections: 1, afterInterview: 1 },
    ]);
  });
});

describe.each(ZONES)("countRejectionsByDay in %s", (timeZone, offset) => {
  const wednesday = new Date(localTime("2026-12-09T15:00:00", offset));
  const at = (wallClock: string): string => localTime(wallClock, offset);
  const byDay = (moves: readonly Rejection[]) =>
    countRejectionsByDay([rejectedFrom(moves)], wednesday, timeZone, 1).map(
      (count) => [count.rejections, count.afterInterview],
    );

  test("counts a move from Interviewing and one from Applied by day", () => {
    expect(
      byDay([
        ["interviewing", at("2026-12-07T10:00:00")],
        ["applied", at("2026-12-09T10:00:00")],
      ]),
    ).toEqual([
      [0, 0],
      [1, 1],
      [0, 0],
      [1, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  test("puts 23:59 in its day and 00:00 in the next", () => {
    expect(
      byDay([
        ["applied", at("2026-12-08T23:59:00")],
        ["applied", at("2026-12-09T00:00:00")],
      ]),
    ).toEqual([
      [0, 0],
      [0, 0],
      [1, 0],
      [1, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  test("puts Sunday 00:00 in Sunday and leaves Saturday 23:59 of last week out", () => {
    expect(
      byDay([
        ["applied", at("2026-12-05T23:59:00")],
        ["applied", at("2026-12-06T00:00:00")],
      ]),
    ).toEqual([
      [1, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  test("counts a job rejected twice in a day twice", () => {
    expect(
      byDay([
        ["interviewing", at("2026-12-08T09:00:00")],
        ["applied", at("2026-12-08T11:00:00")],
      ]),
    ).toEqual([
      [0, 0],
      [0, 0],
      [2, 1],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  test("gives 0 for the days after today", () => {
    expect(byDay([["applied", at("2026-12-10T09:00:00")]])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });
});
