import { gzipSync } from "node:zlib";
import { daysBefore } from "@job-finder/utilities/moments";
import { describe, expect, test } from "vitest";
import type { CompanyBoardClient } from "../company-board-client.ts";
import { findSameJobs, isSameCompany, isSameTitle } from "../same-job.ts";
import { clientOf, whole } from "./collection-client.ts";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const UNITED_STATES = { code: "US", name: "United States" };
// A host that gives no account, so that the names alone are compared.
const OTHER_LINK = "https://careers.example.com/jobs/1";
const UUID = "0b7c6a52-1111-4222-8333-944455556666";

const WANTED = { company: "Maple Learning", title: "Frontend Engineer" };

function linkOf(id: number): string {
  return `https://job-boards.greenhouse.io/maplelearning/jobs/${String(id)}`;
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    company: "Maple Learning",
    title: "Frontend Engineer",
    location: "Remote, United States",
    url: linkOf(1),
    ats: "Greenhouse",
    is_recruiter: false,
    first_seen: NOW.toISOString(),
    ...overrides,
  };
}

function clientWith(rows: readonly unknown[], lastUpdated: Date = NOW) {
  let passes = 0;
  const collection = clientOf(
    () => Promise.resolve(whole(gzipSync(JSON.stringify(rows)))),
    { last_updated: lastUpdated.toISOString(), chunks: ["0"] },
  );
  const client: CompanyBoardClient = {
    ...collection,
    readManifest() {
      passes += 1;
      return collection.readManifest();
    },
  };
  return { client, passes: () => passes };
}

// The links of the rows left for the wanted job.
async function linksFound(
  rows: readonly unknown[],
  country: typeof UNITED_STATES | undefined = UNITED_STATES,
): Promise<string[]> {
  const [found] = await findSameJobs(clientWith(rows).client, {
    now: NOW,
    country,
    wanted: [WANTED],
  });
  return found?.rows.map(({ url }) => url) ?? [];
}

function isSame(
  company: string,
  rowCompany: string,
  url = OTHER_LINK,
): boolean {
  return isSameCompany(company, { company: rowCompany, url });
}

describe("isSameCompany", () => {
  test.each([
    ["equal forms", "Maple Learning", "maplelearning"],
    ["accents, case and punctuation", "Éclair-Works", "ECLAIR WORKS"],
    ["& read as and", "Harbor & Finch", "harborandfinch"],
    ["and left out of the alert's", "Harbor and Finch", "harborfinch"],
    ["and left out of the row's", "Harbor Finch", "Harbor & Finch"],
    ["form words left out of the alert's", "The Oak Company", "Oak"],
    ["form words left out of the row's", "Oak", "The Oak Company"],
    ["the row's beginning the alert's", "Northwind Analytics", "north wind"],
    ["the alert's beginning the row's", "Wren", "Wrenfield"],
  ])("is true for %s", (_way, company, rowCompany) => {
    expect(isSame(company, rowCompany)).toBe(true);
  });

  test.each(
    "inc llc ltd corp corporation co company gmbh plc lp limited incorporated group holdings technologies technology labs hq ai io software systems the".split(
      " ",
    ),
  )("leaves the company-form word %s out", (word) => {
    expect(isSame(`Oak ${word}`, "Oak")).toBe(true);
  });

  test.each([
    ["a Greenhouse link", "https://boards.greenhouse.io/Maple-Learning/jobs/1"],
    ["a Lever link", `https://jobs.lever.co/maple-learning/${UUID}`],
    ["an Ashby link", `https://jobs.ashbyhq.com/Maple.Learning/${UUID}`],
    ["a host that only ends alike", "https://jobs.clever.co/maplelearning/1"],
  ])("is true for the account in %s", (_what, url) => {
    expect(isSame("Maple Learning", "mlx", url)).toBe(true);
  });

  test.each([
    ["a shorter form of three characters", "Oak", "Oakridge"],
    ["a name that leaves no word", "???", "???"],
    ["a name of another script", "株式会社", "Maple"],
    [
      "two companies that share a later word",
      "Harbor Labs",
      "Northgate Harbor",
    ],
  ])("is false for %s", (_what, company, rowCompany) => {
    expect(isSame(company, rowCompany)).toBe(false);
  });

  test.each([
    ["another host", "https://careers.example.com/maplelearning/?gh_jid=1"],
    ["a Workable link", "https://apply.workable.com/maplelearning"],
  ])("takes no account from %s", (_what, url) => {
    expect(isSame("Maple Learning", "mlx", url)).toBe(false);
  });
});

describe("isSameTitle", () => {
  test.each([
    ["front-end", "Front-End Engineer", "Frontend Engineer"],
    ["front end", "Front End Engineer", "Frontend Engineer"],
    ["back-end", "Back-End Engineer", "Backend Engineer"],
    ["back end", "Back End Engineer", "Backend Engineer"],
    ["full-stack", "Full-Stack Engineer", "Full Stack Engineer"],
    ["fullstack", "Fullstack Engineer", "Full Stack Engineer"],
    ["a swap inside a longer word", "Front-Ender", "Frontender"],
    ["sr", "Sr. Engineer", "Senior Engineer"],
    ["jr", "Jr Engineer", "Junior Engineer"],
    ["swe", "SWE II", "Software Engineer II"],
    ["another order", "Engineer, Senior Frontend", "Senior Frontend Engineer"],
    ["a repeated word", "Engineer - Engineer", "Engineer"],
    ["accents", "Ingénieur", "Ingenieur"],
  ])("is true for %s", (_what, first, second) => {
    expect(isSameTitle(first, second)).toBe(true);
  });

  test.each(
    "remote hybrid onsite us usa united states the a of and for in to".split(
      " ",
    ),
  )("leaves the word %s out", (word) => {
    expect(isSameTitle(`Engineer (${word.toUpperCase()})`, "Engineer")).toBe(
      true,
    );
  });

  test.each([
    ["one more word", "Senior Frontend Engineer", "Frontend Engineer"],
    ["on-site, which stays", "Engineer (On-site)", "Engineer"],
    ["titles that leave no word", "Remote, United States", "Hybrid"],
    ["titles of no word at all", "", "---"],
  ])("is false for %s", (_what, first, second) => {
    expect(isSameTitle(first, second)).toBe(false);
  });
});

describe("findSameJobs", () => {
  test("gives each wanted job the rows that fit it, in one pass", async () => {
    const { client, passes } = clientWith([
      row({ url: linkOf(1) }),
      row({ url: linkOf(2), title: "Design Engineer" }),
      row({ url: linkOf(1) }),
    ]);
    const design = { company: "Maple Learning", title: "Design Engineer" };
    const nobody = { company: "Maple Learning", title: "Data Engineer" };

    const found = await findSameJobs(client, {
      now: NOW,
      country: UNITED_STATES,
      wanted: [WANTED, design, nobody, WANTED],
    });

    expect(
      found.map(({ wanted, rows }) => [wanted, rows.map(({ url }) => url)]),
    ).toEqual([
      [WANTED, [linkOf(1), linkOf(1)]],
      [design, [linkOf(2)]],
      [nobody, []],
      [WANTED, [linkOf(1), linkOf(1)]],
    ]);
    expect(passes()).toBe(1);
  });

  test("gives a row's link, title, company and place, trimmed", async () => {
    const { client } = clientWith([
      row({ company: " Maple Learning ", location: " Austin " }),
    ]);

    const [found] = await findSameJobs(client, {
      now: NOW,
      country: undefined,
      wanted: [WANTED],
    });

    expect(found?.rows).toEqual([
      {
        url: linkOf(1),
        title: "Frontend Engineer",
        company: "Maple Learning",
        locationText: "Austin",
        firstSeenAt: NOW.toISOString(),
      },
    ]);
  });

  test.each([null, "soon"])(
    "gives a row no time for the first seen value %s",
    async (firstSeen) => {
      const { client } = clientWith([row({ first_seen: firstSeen })]);

      const [found] = await findSameJobs(client, {
        now: NOW,
        country: undefined,
        wanted: [WANTED],
      });

      expect(found?.rows[0]?.firstSeenAt).toBeUndefined();
    },
  );

  test.each([
    ["a recruiter's row", { is_recruiter: true }],
    ["a row of a board the app cannot read", { ats: "Workday" }],
    [
      "a link no board can be asked about",
      { url: "https://maplelearning.example.com/jobs/1" },
    ],
    ["a row with no title", { title: " " }],
    ["a row with no company", { company: null }],
    ["a row with no link", { url: undefined }],
  ])("never fits %s", async (_what, overrides) => {
    expect(await linksFound([row(overrides)])).toEqual([]);
  });

  test.each([
    ["first seen a year ago", { first_seen: daysBefore(NOW, 365) }],
    ["with no time first seen", { first_seen: null }],
    ["of a board's name in capitals", { ats: "GREENHOUSE" }],
    ["with no place", { location: null }],
    ["in the home country", { location: "Austin, USA" }],
  ])("fits a row %s", async (_what, overrides) => {
    expect(await linksFound([row(overrides)])).toEqual([linkOf(1)]);
  });

  test("fits a title the timed check does not want", async () => {
    const wanted = { company: "Maple Learning", title: "Sales Manager" };
    const { client } = clientWith([row({ title: "Sales Manager" })]);

    const [found] = await findSameJobs(client, {
      now: NOW,
      country: undefined,
      wanted: [wanted],
    });

    expect(found?.rows).toHaveLength(1);
  });

  test("leaves out a row that names only another country, but not with no home", async () => {
    const rows = [row({ location: "Berlin, Germany" })];

    expect(await linksFound(rows)).toEqual([]);
    const [found] = await findSameJobs(clientWith(rows).client, {
      now: NOW,
      country: undefined,
      wanted: [WANTED],
    });
    expect(found?.rows).toHaveLength(1);
  });

  test("rejects on a collection that is out of date", async () => {
    const { client } = clientWith([row()], daysBefore(NOW, 4));

    await expect(
      findSameJobs(client, {
        now: NOW,
        country: undefined,
        wanted: [WANTED],
      }),
    ).rejects.toThrow("The collection of company boards is out of date.");
  });
});
