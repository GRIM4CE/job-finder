import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  insertWaitingListing,
  markListingMissing,
  saveListingRead,
} from "../../jobs/listing-queries.ts";
import {
  insertListingTry,
  type ListingTryOutcome,
} from "../../jobs/listing-try-queries.ts";
import { saveOwnerListing } from "../../jobs/owner-listing-queries.ts";
import { insertPosting } from "../../jobs/posting-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { countJobPageReadsByWeek } from "../job-page-read-counts.ts";

// A Wednesday. Its week starts on Sunday, December 27.
const NOW = new Date("2026-12-30T12:00:00.000Z");
const THIS_WEEK = "2026-12-29T09:00:00.000Z";
const LAST_WEEK = "2026-12-22T09:00:00.000Z";
const NO_TRIES = { triedCount: 0, readCount: 0 };
const EMPTY_WEEK = {
  firstTry: NO_TRIES,
  secondTry: NO_TRIES,
  unreadJobCount: 0,
};

let database: Database;
let jobCount = 0;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addJob(): number {
  jobCount += 1;
  const { id } = insertPosting(database, {
    canonicalKey: `job-${String(jobCount)}`,
    title: "Product Engineer",
    company: "Northwind Labs",
    location: "Remote",
    url: undefined,
    firstSeenAt: LAST_WEEK,
    lastSeenAt: LAST_WEEK,
  });
  insertWaitingListing(database, id, LAST_WEEK);
  return id;
}

type Try = {
  readonly at?: string;
  readonly site?: string;
  readonly number?: number;
  readonly outcome?: ListingTryOutcome;
};

function addTry(
  postingId: number,
  { at = THIS_WEEK, site = "linkedin", number = 1, outcome = "read" }: Try = {},
): void {
  insertListingTry(database, {
    postingId,
    site,
    tryNumber: number,
    outcome,
    triedAt: at,
  });
}

function read(postingId: number, readAt: string): void {
  saveListingRead(
    database,
    postingId,
    {
      reader: undefined,
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: undefined,
      industry: undefined,
      postedAt: undefined,
    },
    readAt,
  );
}

function miss(postingId: number): void {
  markListingMissing(database, postingId, "The site answered 429.");
}

function counts() {
  return countJobPageReadsByWeek(database, NOW, "UTC");
}

function weeksOf(site: string) {
  return counts().sites.find((one) => one.site === site)?.weeks ?? [];
}

describe("the weeks", () => {
  test("are four Sundays, newest first, and the first holds now", () => {
    expect(counts().weekStarts).toEqual([
      "2026-12-27",
      "2026-12-20",
      "2026-12-13",
      "2026-12-06",
    ]);
    expect(
      countJobPageReadsByWeek(
        database,
        new Date("2027-01-03T00:00:00.000Z"),
        "UTC",
      ).weekStarts[0],
    ).toBe("2027-01-03");
  });

  test("are cut at Sunday's midnight, and a try older than the four is in none", () => {
    for (const at of [
      "2026-12-26T23:59:59.999Z",
      "2026-12-27T00:00:00.000Z",
      "2026-12-06T00:00:00.000Z",
      "2026-12-05T23:59:59.999Z",
      "2026-11-01T09:00:00.000Z",
    ]) {
      addTry(addJob(), { at });
    }

    expect(weeksOf("linkedin").map((week) => week.firstTry.triedCount)).toEqual(
      [1, 1, 0, 1],
    );
  });

  test("are those of the time zone it is given", () => {
    addTry(addJob(), { at: "2026-12-27T03:00:00.000Z" });

    const [linkedIn] = countJobPageReadsByWeek(database, NOW, "-05:00").sites;

    expect(linkedIn?.weeks.map((week) => week.firstTry.triedCount)).toEqual([
      0, 1, 0, 0,
    ]);
  });
});

describe("the tries", () => {
  test("leave a gone page out of both numbers", () => {
    addTry(addJob(), { outcome: "gone" });
    addTry(addJob(), { number: 2, outcome: "gone" });
    addTry(addJob(), { outcome: "refused" });
    addTry(addJob(), { outcome: "failed" });
    addTry(addJob());

    expect(weeksOf("linkedin")[0]).toMatchObject({
      firstTry: { triedCount: 3, readCount: 1 },
      secondTry: NO_TRIES,
    });
  });

  test("count a third try as a second one", () => {
    const job = addJob();
    addTry(job, { outcome: "refused" });
    addTry(job, { number: 2, outcome: "refused" });
    addTry(job, { number: 3 });

    expect(weeksOf("linkedin")[0]).toMatchObject({
      firstTry: { triedCount: 1, readCount: 0 },
      secondTry: { triedCount: 2, readCount: 1 },
    });
  });
});

describe("the jobs not read", () => {
  function unreadOf(site: string): number[] {
    return weeksOf(site).map((week) => week.unreadJobCount);
  }

  test("count a missing job once, in the week and at the site of its latest try", () => {
    const moved = addJob();
    addTry(moved, { at: LAST_WEEK, outcome: "refused" });
    addTry(moved, { site: "built_in", number: 2, outcome: "refused" });
    miss(moved);
    const stayed = addJob();
    addTry(stayed, { at: LAST_WEEK, outcome: "refused" });
    addTry(stayed, { at: LAST_WEEK, number: 2, outcome: "refused" });
    miss(stayed);

    expect(unreadOf("linkedin")).toEqual([0, 1, 0, 0]);
    expect(unreadOf("built_in")).toEqual([1, 0, 0, 0]);
  });

  test("leave out a job that was read, one that is waiting and one with no try", () => {
    const wasRead = addJob();
    addTry(wasRead, { outcome: "refused" });
    addTry(wasRead, { number: 2 });
    read(wasRead, THIS_WEEK);
    addTry(addJob(), { outcome: "refused" });
    miss(addJob());

    expect(unreadOf("linkedin")).toEqual([0, 0, 0, 0]);
  });

  test("still count a job the owner typed the text of", () => {
    const job = addJob();
    addTry(job, { outcome: "refused" });
    miss(job);
    saveOwnerListing(
      database,
      {
        postingId: job,
        url: null,
        title: "Product Engineer",
        company: "Northwind Labs",
        description: "Typed by hand for this test.",
        readStatus: "typed",
      },
      NOW,
    );

    expect(unreadOf("linkedin")).toEqual([1, 0, 0, 0]);
  });
});

describe("the jobs read on a company's board", () => {
  test("count in the week of their read, and a listing with no board address does not", () => {
    for (const readAt of [THIS_WEEK, LAST_WEEK, LAST_WEEK]) {
      const job = addJob();
      read(job, readAt);
      database
        .prepare(
          "UPDATE listing SET company_board_url = ? WHERE posting_id = ?",
        )
        .run("https://boards.greenhouse.io/northwindlabs/jobs/1", job);
    }
    read(addJob(), THIS_WEEK);

    expect(counts().boardReadCounts).toEqual([1, 2, 0, 0]);
  });
});

describe("the sites", () => {
  test("start with LinkedIn on an empty database, with zeros", () => {
    expect(counts()).toMatchObject({
      boardReadCounts: [0, 0, 0, 0],
      sites: [
        {
          site: "linkedin",
          weeks: [EMPTY_WEEK, EMPTY_WEEK, EMPTY_WEEK, EMPTY_WEEK],
        },
      ],
    });
  });

  test("are LinkedIn, then Built In, then the rest by name", () => {
    for (const site of [
      "jobs.example.test",
      "built_in",
      "apply.example.test",
    ]) {
      addTry(addJob(), { site });
    }

    expect(counts().sites.map((one) => one.site)).toEqual([
      "linkedin",
      "built_in",
      "apply.example.test",
      "jobs.example.test",
    ]);
  });

  test("leave out a site whose only tries are gone or older than the four weeks", () => {
    addTry(addJob(), { site: "built_in", outcome: "gone" });
    addTry(addJob(), {
      site: "jobs.example.test",
      at: "2026-12-01T09:00:00.000Z",
    });

    expect(counts().sites.map((one) => one.site)).toEqual(["linkedin"]);
  });
});
