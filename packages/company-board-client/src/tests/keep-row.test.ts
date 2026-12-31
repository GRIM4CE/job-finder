import { daysBefore } from "@job-finder/utilities/moments";
import { describe, expect, test } from "vitest";
import { homeOf, keepRow } from "../keep-row.ts";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const UNITED_STATES = homeOf({ code: "US", name: "United States" });

const ROW = {
  company: "maplelearning",
  title: "Senior Frontend Engineer",
  location: "Remote, United States",
  url: "https://job-boards.greenhouse.io/maplelearning/jobs/7453081002",
  ats: "Greenhouse",
  is_recruiter: false,
  first_seen: "2026-12-09T13:41:43.302735Z",
};

function isKept(
  overrides: Record<string, unknown>,
  home = UNITED_STATES,
): boolean {
  return keepRow({ ...ROW, ...overrides }, { now: NOW, home }) !== undefined;
}

describe("a row of the collection", () => {
  test("is kept with its link, title, company, place and time first seen", () => {
    expect(keepRow(ROW, { now: NOW, home: UNITED_STATES })).toEqual({
      url: ROW.url,
      title: "Senior Frontend Engineer",
      company: "maplelearning",
      locationText: "Remote, United States",
      firstSeen: Date.parse("2026-12-09T13:41:43.302Z"),
    });
  });

  test.each([
    ["first seen just under 3 days ago", 1, true],
    ["first seen 3 days ago to the moment", 0, false],
    ["first seen over 3 days ago", -1, false],
  ])("is judged by its age when %s", (_what, milliseconds, isExpected) => {
    const firstSeen = new Date(daysBefore(NOW, 3).getTime() + milliseconds);

    expect(isKept({ first_seen: firstSeen.toISOString() })).toBe(isExpected);
  });

  test.each(["greenhouse", "LEVER", "Ashby", "workable"])(
    "is kept when its board is %s",
    (ats) => {
      expect(isKept({ ats })).toBe(true);
    },
  );

  test.each([
    ["with no time first seen", { first_seen: null }],
    ["with a time that cannot be read", { first_seen: "yesterday" }],
    ["of another board", { ats: "Workday" }],
    ["of no board", { ats: null }],
    ["of a recruiter", { is_recruiter: true }],
    ["with an unwanted title", { title: "Backend Engineer" }],
    ["with no title", { title: " " }],
    ["with no company", { company: null }],
    ["with no link", { url: undefined }],
    ["with a link of another shape", { url: "https://example.com/jobs/1" }],
  ])("is dropped %s", (_what, overrides) => {
    expect(isKept(overrides)).toBe(false);
  });

  test.each([undefined, null, "a row", [ROW]])(
    "is dropped when it is %j and no object",
    (row) => {
      expect(keepRow(row, { now: NOW, home: UNITED_STATES })).toBeUndefined();
    },
  );

  test("is kept with no mark of a recruiter and no place", () => {
    expect(isKept({ is_recruiter: undefined, location: null })).toBe(true);
  });
});

describe("the place of a row, with the United States as home", () => {
  test.each([
    "Remote, United States",
    "Remote - US",
    "Germany or USA",
    "Toronto, Canada; U.S.",
    "united states and Mexico",
    "New York, NY",
    "New Mexico",
    "Jersey City, NJ",
    "Atlanta, Georgia",
    "Remote",
    "Hybrid / On-site",
    "Berlin",
    "Remote in the Philippines",
    "Portland, Oregon",
    "Andover",
  ])("keeps %s", (location) => {
    expect(isKept({ location })).toBe(true);
  });

  test.each([
    "Berlin, Germany",
    "germany",
    "Remote Canada",
    "Canada (Remote)",
    "India only",
    "Hybrid: Brazil",
    "In-office | Japan",
    "London - UK",
    "Dubai, UAE",
    "London, England",
    "Glasgow, Scotland",
    "Cardiff, Wales",
    "Seoul, Korea",
    "Prague, Czech Republic",
    "Istanbul, Turkey",
    "Remote or France",
    "Spain and Portugal",
    "Lima — Peru",
    "join us; Kenya",
  ])("drops %s", (location) => {
    expect(isKept({ location })).toBe(false);
  });

  test.each(["Berlin, Germany", "London, UK", "Remote, United States"])(
    "keeps %s with no home",
    (location) => {
      const rules = { now: NOW, home: homeOf(undefined) };

      expect(keepRow({ ...ROW, location }, rules)).toBeDefined();
    },
  );
});

describe("the place of a row, with the United Kingdom as home", () => {
  const home = homeOf({ code: "gb", name: "United Kingdom" });

  test.each([
    ["London, UK", true],
    ["London, England", true],
    ["GB or Germany", true],
    ["Berlin, Germany", false],
    ["Austin, United States", false],
  ])("judges %s", (location, isExpected) => {
    expect(isKept({ location }, home)).toBe(isExpected);
  });
});
