import { describe, expect, test } from "vitest";
import {
  applicationLineWords,
  dismissedBeforeText,
  postedAgainText,
} from "../application-line-text";

const NOW = new Date("2026-12-14T15:00:00.000Z");

function trailOf(appliedAt: string | null, now = NOW, timeZone = "UTC") {
  return applicationLineWords(appliedAt, now, timeZone).trail;
}

describe("applicationLineWords", () => {
  test("leads with the words before the title", () => {
    expect(applicationLineWords(null, NOW, "UTC").lead).toBe("You applied to");
  });

  test.each([
    ["today", "2026-12-14T01:00:00.000Z", "here today."],
    ["yesterday", "2026-12-13T20:00:00.000Z", "here yesterday."],
    ["2 days ago", "2026-12-12T20:00:00.000Z", "here 2 days ago."],
    ["45 days ago", "2026-10-30T09:00:00.000Z", "here 45 days ago."],
  ])("reads %s", (_name, appliedAt, trail) => {
    expect(trailOf(appliedAt)).toBe(trail);
  });

  test("has no time when there is no move to Applied", () => {
    expect(trailOf(null)).toBe("here.");
  });

  test("counts calendar days in the time zone, not 24 hours", () => {
    const justAfterMidnight = new Date("2026-12-14T00:30:00.000Z");
    const lateYesterday = "2026-12-13T23:30:00.000Z";
    expect(trailOf(lateYesterday, justAfterMidnight, "UTC")).toBe(
      "here yesterday.",
    );
    expect(trailOf(lateYesterday, justAfterMidnight, "+13:00")).toBe(
      "here today.",
    );
    expect(trailOf(lateYesterday, justAfterMidnight, "-08:00")).toBe(
      "here today.",
    );
  });

  test("two moments under 24 hours apart can be two days apart", () => {
    const now = new Date("2026-12-14T00:10:00.000Z");
    expect(trailOf("2026-12-12T23:50:00.000Z", now, "UTC")).toBe(
      "here 2 days ago.",
    );
  });
});

describe("postedAgainText", () => {
  const APPLIED = "2026-10-28T09:00:00.000Z";
  const ENDED = "2026-11-27T09:00:00.000Z";

  test.each([
    ["no_response", "Posted again. You applied on Oct 28 and got no response."],
    ["rejected", "Posted again. You applied on Oct 28 and were rejected."],
    ["withdrawn", "Posted again. You applied on Oct 28 and withdrew."],
  ] as const)("says how an application ended as %s", (status, text) => {
    expect(
      postedAgainText(
        { status, applied_at: APPLIED, status_event_at: ENDED },
        "UTC",
      ),
    ).toBe(text);
  });

  test.each([
    ["no_response", "Posted again. You closed it as No response on Nov 27."],
    ["rejected", "Posted again. You closed it as Rejected on Nov 27."],
    ["withdrawn", "Posted again. You closed it as Withdrawn on Nov 27."],
  ] as const)(
    "names the status and the day it was closed when it was never applied to, as %s",
    (status, text) => {
      expect(
        postedAgainText(
          { status, applied_at: null, status_event_at: ENDED },
          "UTC",
        ),
      ).toBe(text);
    },
  );

  test("reads the day in the time zone", () => {
    expect(
      postedAgainText(
        {
          status: "withdrawn",
          applied_at: "2026-10-28T23:30:00.000Z",
          status_event_at: ENDED,
        },
        "+13:00",
      ),
    ).toBe("Posted again. You applied on Oct 29 and withdrew.");
  });
});

describe("dismissedBeforeText", () => {
  test("says the job was posted again and the day it was dismissed, in the time zone", () => {
    const dismissedAt = "2026-12-03T23:30:00.000Z";

    expect(dismissedBeforeText(dismissedAt, "UTC")).toBe(
      "Posted again. You dismissed it on Dec 3.",
    );
    expect(dismissedBeforeText(dismissedAt, "+13:00")).toBe(
      "Posted again. You dismissed it on Dec 4.",
    );
  });
});
