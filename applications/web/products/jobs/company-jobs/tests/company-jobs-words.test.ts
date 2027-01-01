import { describe, expect, test } from "vitest";
import type { ScoredCompanyJob } from "@job-finder/database/company-job-queries";
import { companyJobRowsOf, otherScoresText } from "../company-jobs-words";

const NOW = new Date("2026-12-14T15:00:00.000Z");
const MILLISECONDS_PER_DAY = 86_400_000;

function daysBeforeNow(days: number): string {
  return new Date(NOW.getTime() - days * MILLISECONDS_PER_DAY).toISOString();
}

function job(fields: Partial<ScoredCompanyJob> = {}): ScoredCompanyJob {
  return {
    id: 1,
    title: "Web Engineer",
    location: "Remote",
    first_seen_at: daysBeforeNow(0),
    can_do: 91,
    want_it: 86,
    worth_applying: 70,
    status: null,
    status_event_at: null,
    ...fields,
  };
}

function stateOf(fields: Partial<ScoredCompanyJob>, now = NOW) {
  return companyJobRowsOf([job(fields)], now, "UTC")[0]?.stateText;
}

describe("otherScoresText", () => {
  test.each([
    ["one job", [72], "Another job here scored 72."],
    ["two jobs", [64, 88], "Other jobs here scored 88 and 64."],
    ["three jobs", [64, 88, 72], "Other jobs here scored 88, 72 and 64."],
    ["four jobs", [56, 72, 88, 64], "Other jobs here scored 88, 72 and 64."],
    ["two equal scores", [72, 72], "Other jobs here scored 72 and 72."],
    ["no job", [], ""],
  ])("reads %s, highest first", (_name, scores, text) => {
    const jobs = scores.map((score) => job({ worth_applying: score }));

    expect(otherScoresText(jobs)).toBe(text);
  });
});

describe("companyJobRowsOf", () => {
  test.each([
    ["saved", "Saved 2 days ago"],
    ["applied", "Applied 2 days ago"],
    ["dismissed", "Dismissed 2 days ago"],
    ["no_response", "No response 2 days ago"],
  ] as const)(
    "names the status %s, with the time of its latest event",
    (status, text) => {
      expect(
        stateOf({
          status,
          status_event_at: daysBeforeNow(2),
          first_seen_at: daysBeforeNow(30),
        }),
      ).toBe(text);
    },
  );

  test("says Seen, with the time it was first seen, for a job with no saved job", () => {
    expect(stateOf({ first_seen_at: daysBeforeNow(5) })).toBe(
      "Seen 5 days ago",
    );
  });

  test.each([
    [0, "today"],
    [1, "yesterday"],
    [2, "2 days ago"],
    [13, "13 days ago"],
    [14, "2 weeks ago"],
    [59, "8 weeks ago"],
    [60, "2 months ago"],
    [729, "24 months ago"],
    [730, "2 years ago"],
  ])("reads %i days ago as %s", (days, text) => {
    expect(stateOf({ first_seen_at: daysBeforeNow(days) })).toBe(
      `Seen ${text}`,
    );
  });

  test("counts calendar days in the time zone it is given, not 24 hours", () => {
    const justAfterMidnight = new Date("2026-12-14T00:30:00.000Z");
    const lateYesterday = { first_seen_at: "2026-12-13T23:30:00.000Z" };

    expect(stateOf(lateYesterday, justAfterMidnight)).toBe("Seen yesterday");
    expect(
      companyJobRowsOf([job(lateYesterday)], justAfterMidnight, "+13:00")[0]
        ?.stateText,
    ).toBe("Seen today");
  });

  test("gives the five newest of six jobs, in the query's order", () => {
    const jobs = [6, 5, 4, 3, 2, 1].map((id) => job({ id }));

    expect(companyJobRowsOf(jobs, NOW, "UTC").map((row) => row.id)).toEqual([
      6, 5, 4, 3, 2,
    ]);
  });
});
