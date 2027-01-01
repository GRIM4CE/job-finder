import { describe, expect, test } from "vitest";
import {
  NO_ADDRESS_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import { unreadPostingOf } from "../unread-posting-content";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const LATER = "2026-12-12T15:00:00.000Z";
const REFUSED_LINE = "The site refused the page.";

const SAVED_JOB = {
  id: 1,
  posting_id: 1,
  status: "saved",
  closed_from: null,
  origin: "app",
  saved_at: "2026-12-10T00:00:00.000Z",
  updated_at: "2026-12-10T00:00:00.000Z",
  never_show_at: null,
} as const;

type Job = Parameters<typeof unreadPostingOf>[0];

// A job that is not saved, with a next try in three hours.
function unreadOf(fields: Partial<Job>) {
  return unreadPostingOf(
    {
      url: "https://jobs.example.com/1",
      read_status: "waiting",
      last_error: siteAnsweredMessage(503),
      read_task_status: "queued",
      read_task_run_after: LATER,
      savedJob: undefined,
      ...fields,
    },
    NOW,
  );
}

describe("unreadPostingOf", () => {
  test("gives the card's line with Retry and Replace for a job with a later try", () => {
    expect(unreadOf({})).toEqual({
      text: `${REFUSED_LINE} Next try in about 3 hours.`,
      hasRetry: true,
      hasReplace: true,
    });
  });

  test("gives Replace and no Retry for a job whose alert gave no link", () => {
    expect(
      unreadOf({
        url: null,
        read_status: "missing",
        last_error: NO_ADDRESS_MESSAGE,
        read_task_status: null,
        read_task_run_after: null,
      }),
    ).toEqual({
      text: "The alert gave no link to the page.",
      hasRetry: false,
      hasReplace: true,
    });
  });

  test("gives Replace and no Retry for a job whose try is due", () => {
    expect(unreadOf({ read_task_run_after: NOW.toISOString() })).toEqual({
      text: `${REFUSED_LINE} Trying again soon.`,
      hasRetry: false,
      hasReplace: true,
    });
  });

  test("gives Retry and no Replace for a saved job", () => {
    expect(
      unreadOf({
        read_status: "missing",
        read_task_status: null,
        read_task_run_after: null,
        savedJob: SAVED_JOB,
      }),
    ).toEqual({
      text: `${REFUSED_LINE} No more tries.`,
      hasRetry: true,
      hasReplace: false,
    });
  });

  test.each([
    ["a job that was read", { read_status: "read", last_error: null }],
    [
      "a saved job with no failed try",
      { last_error: null, savedJob: SAVED_JOB },
    ],
    ["a saved job with no listing", { read_status: null, savedJob: SAVED_JOB }],
  ] as const)("gives nothing for %s", (_name, fields) => {
    expect(unreadOf(fields)).toBeUndefined();
  });
});
