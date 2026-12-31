import { describe, expect, test } from "vitest";
import {
  NO_ADDRESS_MESSAGE,
  NO_LISTING_MESSAGE,
  OVER_BUDGET_SKIP_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import { unreadLineOf } from "../unread-line-text";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const LINKEDIN = "https://www.linkedin.com/jobs/view/1";
const BUILT_IN = "https://builtin.com/job/1";
const OTHER = "https://jobs.example.com/1";
const REFUSED = siteAnsweredMessage(429);

function laterBy(minutes: number): string {
  return new Date(NOW.getTime() + minutes * 60_000).toISOString();
}

function line(fields: {
  url?: string | null;
  read_status?: "waiting" | "missing";
  last_error?: string;
  read_task_status?: "queued" | "running" | null;
  read_task_run_after?: string | null;
}) {
  return unreadLineOf(
    {
      url: LINKEDIN,
      read_status: "waiting",
      last_error: REFUSED,
      read_task_status: null,
      read_task_run_after: null,
      ...fields,
    },
    NOW,
  );
}

describe("unreadLineOf, the reason", () => {
  test.each([
    [LINKEDIN, "LinkedIn refused the page."],
    [BUILT_IN, "Built In refused the page."],
    [OTHER, "The site refused the page."],
    [null, "The site refused the page."],
    ["not an address", "The site refused the page."],
  ])(
    "names the site of %s when it answered, not with the page",
    (url, text) => {
      expect(line({ url, read_status: "missing" }).text).toBe(
        `${text} No more tries.`,
      );
    },
  );

  test.each([
    [OVER_BUDGET_SKIP_MESSAGE, "Skipped: over the model budget."],
    [NO_LISTING_MESSAGE, "The page shows no job. No more tries."],
    ["The request timed out.", "The page could not be read. No more tries."],
    [
      "Claude's answer could not be used.",
      "The page could not be read. No more tries.",
    ],
    ["Details missing.", "The page could not be read. No more tries."],
  ])(
    "says what went wrong for %s without showing the stored text",
    (stored, text) => {
      expect(line({ read_status: "missing", last_error: stored }).text).toBe(
        text,
      );
    },
  );

  test("does not treat a text that only starts with the skip message as a budget skip", () => {
    expect(
      line({
        read_status: "missing",
        last_error: `${OVER_BUDGET_SKIP_MESSAGE} Again.`,
      }),
    ).toEqual({
      text: "The page could not be read. No more tries.",
      hasRetry: true,
    });
  });

  test("says the alert gave no link, with no next step and no Retry", () => {
    expect(
      line({
        read_status: "missing",
        last_error: NO_ADDRESS_MESSAGE,
        url: null,
      }),
    ).toEqual({ text: "The alert gave no link to the page.", hasRetry: false });
  });
});

describe("unreadLineOf, what happens next", () => {
  test.each([
    [20, "Next try in less than an hour."],
    [29, "Next try in less than an hour."],
    [30, "Next try in about 1 hour."],
    [50, "Next try in about 1 hour."],
    [180, "Next try in about 3 hours."],
    [19 * 60, "Next try in about 19 hours."],
  ])(
    "with a read queued %i minutes ahead says %s and offers Retry",
    (minutes, text) => {
      expect(
        line({
          read_task_status: "queued",
          read_task_run_after: laterBy(minutes),
        }),
      ).toEqual({ text: `LinkedIn refused the page. ${text}`, hasRetry: true });
    },
  );

  test("with a read due now or running says it tries again soon and offers no Retry", () => {
    const soon = {
      text: "LinkedIn refused the page. Trying again soon.",
      hasRetry: false,
    };

    expect(
      line({ read_task_status: "queued", read_task_run_after: laterBy(0) }),
    ).toEqual(soon);
    expect(
      line({ read_task_status: "queued", read_task_run_after: laterBy(-90) }),
    ).toEqual(soon);
    expect(
      line({ read_task_status: "running", read_task_run_after: laterBy(-90) }),
    ).toEqual(soon);
  });

  test("with a missing listing says there are no more tries and offers Retry", () => {
    expect(line({ read_status: "missing" })).toEqual({
      text: "LinkedIn refused the page. No more tries.",
      hasRetry: true,
    });
  });

  test("after a budget skip says nothing more and offers Retry", () => {
    expect(
      line({ read_status: "missing", last_error: OVER_BUDGET_SKIP_MESSAGE }),
    ).toEqual({ text: "Skipped: over the model budget.", hasRetry: true });
  });

  test("with a waiting listing and no open task says nothing more and offers Retry", () => {
    expect(line({})).toEqual({
      text: "LinkedIn refused the page.",
      hasRetry: true,
    });
  });
});
