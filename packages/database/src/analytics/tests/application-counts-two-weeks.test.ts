import { describe, expect, test } from "vitest";
import {
  countApplicationsByDay,
  countLiveInterviewsByDay,
  countRejectionsByDay,
  dayStartsEndingThisWeek,
} from "../application-counts.ts";
import type { ApplicationHistory } from "../application-history-queries.ts";
import { localTime, ZONES } from "./zone-times.ts";

const TWO_WEEKS = 2;
const DAY_COUNT = 14;

function history(
  appliedAt: string,
  moves: readonly (readonly [from: string, to: string, at: string])[] = [],
): ApplicationHistory {
  return {
    savedJobId: 1,
    status: "applied",
    appliedAt,
    moves: moves.map(([from, to, at], index) => ({
      id: index + 1,
      saved_job_id: 1,
      from_status: from,
      to_status: to,
      at,
      recorded_at: at,
      note: null,
    })),
  };
}

describe("dayStartsEndingThisWeek over 2 weeks", () => {
  test("names the 14 days from last week's Sunday to this week's Saturday", () => {
    const days = dayStartsEndingThisWeek(
      TWO_WEEKS,
      new Date("2026-12-09T15:00:00.000Z"),
      "UTC",
    );

    expect(days).toHaveLength(DAY_COUNT);
    expect(days[0]).toBe("2026-11-29");
    expect(days[6]).toBe("2026-12-05");
    expect(days[7]).toBe("2026-12-06");
    expect(days[13]).toBe("2026-12-12");
  });

  test("counts back across a year end", () => {
    const days = dayStartsEndingThisWeek(
      TWO_WEEKS,
      new Date("2027-01-05T12:00:00.000Z"),
      "UTC",
    );

    expect(days[0]).toBe("2026-12-27");
    expect(days[13]).toBe("2027-01-09");
  });
});

describe.each(ZONES)(
  "the counts by day over 2 weeks in %s",
  (timeZone, offset) => {
    const wednesday = new Date(localTime("2026-12-09T15:00:00", offset));
    const at = (wallClock: string): string => localTime(wallClock, offset);

    test("counts applications in both weeks and gives 0 after today", () => {
      const counts = countApplicationsByDay(
        [
          history(at("2026-11-28T23:59:00")),
          history(at("2026-11-29T00:00:00")),
          history(at("2026-12-05T23:59:00")),
          history(at("2026-12-06T00:00:00")),
          history(at("2026-12-09T09:00:00")),
          history(at("2026-12-10T09:00:00")),
        ],
        wednesday,
        timeZone,
        TWO_WEEKS,
      );

      expect(counts).toEqual([1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0]);
    });

    test("counts a stay in Interviewing in every day from its start to today", () => {
      const counts = countLiveInterviewsByDay(
        [
          history(at("2026-11-01T09:00:00"), [
            ["applied", "interviewing", at("2026-12-04T10:00:00")],
          ]),
        ],
        wednesday,
        timeZone,
        TWO_WEEKS,
      );

      expect(counts).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
    });

    test("counts a stay that began before the range in every day of it so far", () => {
      const counts = countLiveInterviewsByDay(
        [
          history(at("2026-11-01T09:00:00"), [
            ["applied", "interviewing", at("2026-11-20T10:00:00")],
          ]),
        ],
        wednesday,
        timeZone,
        TWO_WEEKS,
      );

      expect(counts).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
    });

    test("counts rejections by day in both weeks and leaves out the days after today", () => {
      const rejections = countRejectionsByDay(
        [
          history(at("2026-11-01T09:00:00"), [
            ["interviewing", "rejected", at("2026-12-02T10:00:00")],
            ["applied", "rejected", at("2026-12-07T10:00:00")],
            ["applied", "rejected", at("2026-12-10T10:00:00")],
          ]),
        ],
        wednesday,
        timeZone,
        TWO_WEEKS,
      );

      expect(rejections).toHaveLength(DAY_COUNT);
      expect(rejections.map((count) => count.rejections)).toEqual([
        0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0,
      ]);
      expect(rejections[3]?.afterInterview).toBe(1);
      expect(rejections[8]?.afterInterview).toBe(0);
    });
  },
);
