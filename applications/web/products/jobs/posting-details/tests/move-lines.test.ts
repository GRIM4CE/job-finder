import { describe, expect, test } from "vitest";
import { cardDatesOf, moveLinesOf } from "../move-lines";

const NOW = new Date("2026-12-10T15:00:00.000Z");

describe("moveLinesOf", () => {
  test.each([
    [
      "rejected",
      "applied",
      "2026-12-02T09:00:00.000Z",
      "Rejected after applying, Dec 2",
    ],
    [
      "accepted",
      "offer",
      "2026-12-10T08:00:00.000Z",
      "Accepted after the offer, today",
    ],
    [
      "withdrawn",
      "saved",
      "2026-12-09T20:00:00.000Z",
      "Withdrawn after saving, yesterday",
    ],
    [
      "withdrawn",
      "reviewing",
      "2026-12-09T20:00:00.000Z",
      "Withdrawn after reviewing, yesterday",
    ],
    [
      "no_response",
      "applied",
      "2026-12-09T20:00:00.000Z",
      "No response after applying, yesterday",
    ],
    [
      "no_response",
      "interviewing",
      "2026-12-09T20:00:00.000Z",
      "No response after interviewing, yesterday",
    ],
    [
      "rejected",
      "interviewing",
      "2026-12-09T20:00:00.000Z",
      "Rejected after interviewing, yesterday",
    ],
  ] as const)(
    "returns the line of a job that was %s from %s",
    (status, closedFrom, eventAt, line) => {
      expect(
        moveLinesOf(
          {
            status,
            closed_from: closedFrom,
            status_event_at: eventAt,
            applied_at: null,
          },
          NOW,
          "UTC",
        ).map(({ text }) => text),
      ).toEqual([line]);
    },
  );

  test("returns the outcome and the day alone when closed_from is NULL", () => {
    expect(
      moveLinesOf(
        {
          status: "rejected",
          closed_from: null,
          status_event_at: "2026-12-10T08:00:00.000Z",
          applied_at: null,
        },
        NOW,
        "UTC",
      ),
    ).toEqual([{ text: "Rejected today", variant: "status-bad" }]);
  });

  test("shows No response in the gray of Withdrawn", () => {
    expect(
      moveLinesOf(
        {
          status: "no_response",
          closed_from: "applied",
          status_event_at: "2026-12-10T08:00:00.000Z",
          applied_at: null,
        },
        NOW,
        "UTC",
      ),
    ).toEqual([{ text: "No response after applying, today", variant: "hint" }]);
  });

  test.each([
    ["saved", ["Saved today"]],
    ["reviewing", ["Reviewing today"]],
    ["applied", ["Applied today"]],
    ["interviewing", ["Applied Dec 2", "Interviewed today"]],
    ["offer", ["Applied Dec 2", "Offer today"]],
    ["accepted", ["Applied Dec 2", "Accepted today"]],
    ["no_response", ["Applied Dec 2", "No response today"]],
    ["withdrawn", ["Applied Dec 2", "Withdrawn today"]],
  ] as const)(
    "shows the day a job was applied to once it is past Applied: %s",
    (status, lines) => {
      expect(
        moveLinesOf(
          {
            status,
            closed_from: null,
            status_event_at: "2026-12-10T08:00:00.000Z",
            applied_at: "2026-12-02T09:00:00.000Z",
          },
          NOW,
          "UTC",
        ).map(({ text }) => text),
      ).toEqual(lines);
    },
  );
});

describe("cardDatesOf", () => {
  const POSTED = "Posted Dec 1";

  test.each([
    ["saved", POSTED, ["Saved today"]],
    ["reviewing", POSTED, ["Reviewing today"]],
    ["applied", "Applied Dec 2", []],
    ["interviewing", "Applied Dec 2", ["Interviewed today"]],
    ["offer", "Applied Dec 2", ["Offer today"]],
    ["rejected", "Applied Dec 2", ["Rejected today"]],
  ] as const)(
    "puts the day applied in the posted time's place once a job is applied to: %s",
    (status, timeText, lines) => {
      const dates = cardDatesOf(
        {
          status,
          closed_from: null,
          status_event_at: "2026-12-10T08:00:00.000Z",
          applied_at: "2026-12-02T09:00:00.000Z",
        },
        POSTED,
        NOW,
        "UTC",
      );

      expect(dates.timeText).toBe(timeText);
      expect(dates.moveLines.map(({ text }) => text)).toEqual(lines);
    },
  );

  test("keeps the posted time on a job that ended without an application", () => {
    expect(
      cardDatesOf(
        {
          status: "withdrawn",
          closed_from: "saved",
          status_event_at: "2026-12-10T08:00:00.000Z",
          applied_at: null,
        },
        POSTED,
        NOW,
        "UTC",
      ),
    ).toEqual({
      timeText: POSTED,
      moveLines: [{ text: "Withdrawn after saving, today", variant: "hint" }],
    });
  });
});
