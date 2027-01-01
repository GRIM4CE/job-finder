import { describe, expect, test } from "vitest";
import { alertSiteName, foundOnOf } from "../alert-site";

const SAVED_JOB = {
  id: 1,
  posting_id: 1,
  status: "saved",
  closed_from: null,
  origin: "app",
  saved_at: "2026-12-10T09:30:00.000Z",
  updated_at: "2026-12-10T09:30:00.000Z",
  never_show_at: null,
} as const;

describe("alertSiteName", () => {
  test.each([
    ["linkedin_alert", "LinkedIn"],
    ["built_in_alert", "Built In"],
  ])("names the site of %s", (source, name) => {
    expect(alertSiteName(source)).toBe(name);
  });

  test.each(["import", "constructor", "", undefined])(
    "names no site for %s",
    (source) => {
      expect(alertSiteName(source)).toBeUndefined();
    },
  );
});

describe("foundOnOf", () => {
  test("gives a job that is not saved its row, with the site", () => {
    expect(
      foundOnOf({ savedJob: undefined, board: null }, "built_in_alert"),
    ).toEqual({
      siteName: "Built In",
    });
  });

  test.each(["himalayas", "linkedin_alert", undefined])(
    "names the board of a posting from one, with %s as its first sighting",
    (source) => {
      expect(
        foundOnOf({ savedJob: undefined, board: "himalayas" }, source),
      ).toEqual({ siteName: "Himalayas" });
    },
  );

  test("names Hacker News for a posting from it", () => {
    expect(
      foundOnOf({ savedJob: undefined, board: "hacker_news" }, "hacker_news"),
    ).toEqual({ siteName: "Hacker News" });
  });

  test("names the company site for a posting from a company's board", () => {
    expect(
      foundOnOf(
        { savedJob: undefined, board: "company_board" },
        "company_board",
      ),
    ).toEqual({ siteName: "Company site" });
  });

  test("keeps the replace link with no known site", () => {
    expect(foundOnOf({ savedJob: undefined, board: null }, undefined)).toEqual({
      siteName: undefined,
    });
  });

  test("gives a saved job no row", () => {
    expect(
      foundOnOf({ savedJob: SAVED_JOB, board: null }, "linkedin_alert"),
    ).toBeUndefined();
  });
});
