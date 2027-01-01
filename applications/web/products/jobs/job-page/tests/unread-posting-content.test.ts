import { describe, expect, test } from "vitest";
import {
  NO_ADDRESS_MESSAGE,
  OVER_BUDGET_SKIP_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import { unreadPostingOf } from "../unread-posting-content";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const LATER = "2026-12-12T15:00:00.000Z";
const REFUSED_LINE = "The site refused the page.";
const SEARCH_ADDRESS =
  "https://www.google.com/search?q=%22Web%20Engineer%22%20%22Otterburn%20Labs%22";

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
      title: "Web Engineer",
      company: "Otterburn Labs",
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
  test("heads a job with a later try Not read yet, with Add link and no Retry", () => {
    expect(unreadOf({})).toEqual({
      heading: "Not read yet",
      text: `${REFUSED_LINE} One more try in about 3 hours.`,
      hasRetry: false,
      hasAddLink: true,
      searchAddress: SEARCH_ADDRESS,
    });
  });

  test("gives the address of a web search for the title and the company", () => {
    expect(unreadOf({})?.searchAddress).toBe(SEARCH_ADDRESS);
  });

  test("leaves a double quote inside the title or the company out of the search", () => {
    expect(
      unreadOf({ title: 'Web "Engineer"', company: 'Otterburn "Labs' })
        ?.searchAddress,
    ).toBe(SEARCH_ADDRESS);
  });

  test("heads a job with a read running Not read yet, with no Retry", () => {
    expect(unreadOf({ read_task_status: "running" })).toMatchObject({
      heading: "Not read yet",
      hasRetry: false,
    });
  });

  test("gives Add link and no Retry for a job whose alert gave no link", () => {
    expect(
      unreadOf({
        url: null,
        read_status: "missing",
        last_error: NO_ADDRESS_MESSAGE,
        read_task_status: null,
        read_task_run_after: null,
      }),
    ).toEqual({
      heading: "Could not be read",
      text: "The alert gave no link to the page.",
      hasRetry: false,
      hasAddLink: true,
      searchAddress: SEARCH_ADDRESS,
    });
  });

  test("gives Add link and no Retry for a job whose try is due", () => {
    expect(unreadOf({ read_task_run_after: NOW.toISOString() })).toEqual({
      heading: "Not read yet",
      text: `${REFUSED_LINE} Trying again soon.`,
      hasRetry: false,
      hasAddLink: true,
      searchAddress: SEARCH_ADDRESS,
    });
  });

  test("gives neither Retry nor Add link for a saved job with no more tries", () => {
    expect(
      unreadOf({
        read_status: "missing",
        read_task_status: null,
        read_task_run_after: null,
        savedJob: SAVED_JOB,
      }),
    ).toEqual({
      heading: "Could not be read",
      text: "The site refused the page twice. No more tries.",
      hasRetry: false,
      hasAddLink: false,
      searchAddress: SEARCH_ADDRESS,
    });
  });

  test.each([
    ["that is not saved", undefined, true],
    ["that is saved", SAVED_JOB, false],
  ])(
    "gives Retry for a job %s whose read was skipped for the budget",
    (_name, savedJob, hasAddLink) => {
      expect(
        unreadOf({
          read_status: "missing",
          last_error: OVER_BUDGET_SKIP_MESSAGE,
          read_task_status: null,
          read_task_run_after: null,
          savedJob,
        }),
      ).toEqual({
        heading: "Could not be read",
        text: "Skipped: over the model budget.",
        hasRetry: true,
        hasAddLink,
        searchAddress: SEARCH_ADDRESS,
      });
    },
  );

  test("heads a job skipped for the budget with a read open Not read yet, with no Retry", () => {
    expect(
      unreadOf({
        last_error: OVER_BUDGET_SKIP_MESSAGE,
        read_task_run_after: NOW.toISOString(),
      }),
    ).toMatchObject({ heading: "Not read yet", hasRetry: false });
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
