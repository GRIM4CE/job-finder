import { describe, expect, test } from "vitest";
import {
  isLatestCheckFailureShown,
  lastCheckName,
  lastCheckText,
  noCheckText,
  notReadText,
} from "../mail-words";

const LAST_POLLED_AT = "2026-12-10T12:00:00.000Z";
const BEFORE = "2026-12-10T11:00:00.000Z";
const AFTER = "2026-12-10T13:00:00.000Z";

describe("lastCheckText", () => {
  test("is the elapsed time alone when the check stored nothing or the count is unknown", () => {
    expect(lastCheckText("6 min ago", 0)).toBe("6 min ago");
    expect(lastCheckText("6 min ago", null)).toBe("6 min ago");
  });

  test("adds one new email in the singular", () => {
    expect(lastCheckText("just now", 1)).toBe("just now, 1 new email");
  });

  test("adds the count of new emails in the plural", () => {
    expect(lastCheckText("just now", 3)).toBe("just now, 3 new emails");
  });
});

describe("lastCheckName", () => {
  test("names the last check that worked while a failed check is shown, and the last check otherwise", () => {
    expect(lastCheckName(true)).toBe("Last check that worked");
    expect(lastCheckName(false)).toBe("Last check");
  });
});

describe("noCheckText", () => {
  test("says none yet while a failed check is shown, and not yet otherwise", () => {
    expect(noCheckText(true)).toBe("None yet");
    expect(noCheckText(false)).toBe("Not yet");
  });
});

describe("notReadText", () => {
  test("says 1 alert in the singular and a count of alerts in the plural", () => {
    expect(notReadText(1)).toBe("1 alert");
    expect(notReadText(3)).toBe("3 alerts");
  });
});

describe("isLatestCheckFailureShown", () => {
  test("is false when no check has finished", () => {
    expect(isLatestCheckFailureShown(undefined, LAST_POLLED_AT)).toBe(false);
  });

  test("is false when the latest finished check is done", () => {
    expect(
      isLatestCheckFailureShown(
        { status: "done", finished_at: AFTER },
        LAST_POLLED_AT,
      ),
    ).toBe(false);
  });

  test("is true for a failure after the last check that worked", () => {
    expect(
      isLatestCheckFailureShown(
        { status: "failed", finished_at: AFTER },
        LAST_POLLED_AT,
      ),
    ).toBe(true);
  });

  test("is false for a failure before the last check that worked", () => {
    expect(
      isLatestCheckFailureShown(
        { status: "failed", finished_at: BEFORE },
        LAST_POLLED_AT,
      ),
    ).toBe(false);
  });

  test("is false for a failure at the very moment of the last check that worked", () => {
    expect(
      isLatestCheckFailureShown(
        { status: "failed", finished_at: LAST_POLLED_AT },
        LAST_POLLED_AT,
      ),
    ).toBe(false);
  });

  test("is true for any failure when no check has worked yet", () => {
    expect(
      isLatestCheckFailureShown(
        { status: "failed", finished_at: BEFORE },
        null,
      ),
    ).toBe(true);
  });

  test("is false for a failure with no end time", () => {
    expect(
      isLatestCheckFailureShown({ status: "failed", finished_at: null }, null),
    ).toBe(false);
  });
});
