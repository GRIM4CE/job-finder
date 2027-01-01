import {
  daysBefore,
  hoursAfter,
  hoursBefore,
} from "@job-finder/utilities/moments";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { queueTask } from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { isKnownBoardJob } from "../add-board-posting.ts";
import type { FullBoardJob } from "../board-job-queries.ts";
import {
  findPostingsAwaitingLookup,
  saveBoardRead,
} from "../board-lookup-queries.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import {
  countListingFetch,
  findListing,
  insertWaitingListing,
  markListingGone,
  queueListingRead,
  recordListingError,
} from "../listing-queries.ts";
import { saveOwnerListing, saveWaitingLink } from "../owner-listing-queries.ts";
import { insertPosting, listFeedPostings } from "../posting-queries.ts";
import { isJobPostedAgain } from "../reposted-job-queries.ts";
import {
  insertDismissedJob,
  insertSavedJob,
  listSavedJobs,
} from "../saved-job-queries.ts";
import { isPostingTooOld } from "../score-queries.ts";
import { insertSighting } from "../sighting-queries.ts";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const HOUR_AGO = hoursBefore(NOW, 1).toISOString();
const MONTH_AGO = daysBefore(NOW, 30).toISOString();
const PARSER = "linkedin_alert";
const KEY = canonicalKey("Harbor & Finch", "Product Engineer");
const ALERT_LINK = "https://www.linkedin.com/jobs/view/9000000002/";
const COMPANY_LINK = "https://jobs.lever.co/harborfinch/4000001";
const OWNER_LINK = "https://jobs.example.com/from-the-owner";

const FULL_JOB: FullBoardJob = {
  title: "Product Engineer, Web",
  company: "Harbor and Finch Inc",
  locationText: "Austin, Texas (remote)",
  salary: {
    minimumCents: 16_500_000,
    maximumCents: 21_500_000,
    period: "year",
    currency: "USD",
  },
  description: "Build the booking screens.",
  postedAt: MONTH_AGO,
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addAlertJob({
  source = PARSER,
  board,
}: { source?: string; board?: "himalayas" } = {}): number {
  const { id } = insertPosting(database, {
    canonicalKey: KEY,
    title: "Product Engineer",
    company: "Harbor & Finch",
    location: "United States (Remote)",
    url: ALERT_LINK,
    firstSeenAt: HOUR_AGO,
    lastSeenAt: HOUR_AGO,
    board,
  });
  insertWaitingListing(database, id, HOUR_AGO);
  insertSighting(database, {
    postingId: id,
    emailMessageId: undefined,
    source,
    sourceUrl: ALERT_LINK,
    location: undefined,
    seenAt: HOUR_AGO,
  });
  return id;
}

function awaiting(): number[] {
  return findPostingsAwaitingLookup(database, PARSER).map(({ id }) => id);
}

function readFromBoard(id: number): void {
  saveBoardRead(
    database,
    id,
    { url: COMPANY_LINK, job: FULL_JOB },
    NOW.toISOString(),
  );
  insertFilterVerdict(database, {
    postingId: id,
    profileVersionId: undefined,
    rule: "closed",
    outcome: "pass",
    reason: "Passes.",
    createdAt: NOW.toISOString(),
  });
}

function setRunning(): void {
  database.prepare("UPDATE task SET status = 'running'").run();
}

function shownAt(moment: Date) {
  return listFeedPostings(database, "new", moment, { limit: 10 }).postings;
}

describe("findPostingsAwaitingLookup", () => {
  test("gives a new posting of the alert with its company and title", () => {
    const id = addAlertJob();

    expect(findPostingsAwaitingLookup(database, PARSER)).toEqual([
      { id, title: "Product Engineer", company: "Harbor & Finch" },
    ]);
  });

  test("gives one whose earlier read has ended", () => {
    const id = addAlertJob();
    queueListingRead(database, id, NOW, NOW);
    database.prepare("UPDATE task SET status = 'done'").run();

    expect(awaiting()).toEqual([id]);
  });

  test.each<[string, (id: number) => void]>([
    ["dismissed", (id) => insertDismissedJob(database, id, NOW.toISOString())],
    [
      "replaced by text the owner typed",
      (id) =>
        saveOwnerListing(
          database,
          {
            postingId: id,
            readStatus: "typed",
            url: null,
            title: "Product Engineer",
            company: "Harbor & Finch",
            description: "Text the owner typed.",
          },
          NOW,
        ),
    ],
    ["tried once", (id) => countListingFetch(database, id)],
    ["with an error stored", (id) => recordListingError(database, id, "No.")],
    ["no longer waiting", (id) => markListingGone(database, id, HOUR_AGO)],
    ["with its read queued", (id) => queueListingRead(database, id, NOW, NOW)],
    [
      "with its read running",
      (id) => {
        queueListingRead(database, id, NOW, NOW);
        setRunning();
      },
    ],
  ])("gives no posting that is %s", (_what, change) => {
    const id = addAlertJob();

    change(id);

    expect(awaiting()).toEqual([]);
  });

  test("is not stopped by another task of the posting, or a read of another posting", () => {
    const id = addAlertJob();
    queueTask(database, "filter_posting", { postingId: id }, NOW, NOW);
    queueListingRead(database, id + 1, NOW, NOW);

    expect(awaiting()).toEqual([id]);
  });

  test("gives no posting from a board", () => {
    addAlertJob({ board: "himalayas" });

    expect(awaiting()).toEqual([]);
  });

  test("gives no posting that only another alert has seen", () => {
    addAlertJob({ source: "built_in_alert" });

    expect(awaiting()).toEqual([]);
  });
});

describe("saveBoardRead", () => {
  test("stores a read and open listing with the board's address and queues the filter", () => {
    const id = addAlertJob();
    const posting = database.prepare("SELECT * FROM posting").get();

    saveBoardRead(
      database,
      id,
      { url: COMPANY_LINK, job: FULL_JOB },
      NOW.toISOString(),
    );

    expect(findListing(database, id)).toMatchObject({
      read_status: "read",
      reader: null,
      is_open: 1,
      industry: null,
      location_text: "Austin, Texas (remote)",
      salary_minimum_cents: 16_500_000,
      salary_maximum_cents: 21_500_000,
      salary_period: "year",
      salary_currency: "USD",
      description: "Build the booking screens.",
      posted_at: MONTH_AGO,
      read_at: NOW.toISOString(),
      company_board_url: COMPANY_LINK,
    });
    expect(database.prepare("SELECT kind, payload FROM task").all()).toEqual([
      { kind: "filter_posting", payload: JSON.stringify({ postingId: id }) },
    ]);
    expect(database.prepare("SELECT * FROM posting").get()).toEqual(posting);
  });
});

describe("a job read from a company's board", () => {
  test("counts its age from when the alert was first seen, not from the company's date", () => {
    const id = addAlertJob();
    readFromBoard(id);

    expect(isPostingTooOld(database, id, NOW)).toBe(false);
    expect(shownAt(NOW)).toMatchObject([{ id, posted_at: MONTH_AGO }]);
    expect(shownAt(hoursAfter(NOW, 48))).toEqual([]);

    database.prepare("UPDATE listing SET company_board_url = NULL").run();

    expect(isPostingTooOld(database, id, NOW)).toBe(true);
    expect(shownAt(NOW)).toEqual([]);
  });

  test("has the company's link ahead of the alert's, and the owner's ahead of both", () => {
    const id = addAlertJob();
    readFromBoard(id);
    const links = () => [
      shownAt(NOW)[0]?.url,
      findJobDetails(database, id)?.url,
    ];

    expect(links()).toEqual([COMPANY_LINK, COMPANY_LINK]);
    expect(shownAt(NOW)[0]?.link_board).toBeNull();
    expect(findJobDetails(database, id)?.link_board).toBeNull();

    database.prepare("UPDATE listing SET company_board_url = NULL").run();
    database.prepare("UPDATE listing SET posted_at = ?").run(HOUR_AGO);
    expect(links()).toEqual([ALERT_LINK, ALERT_LINK]);

    database
      .prepare("UPDATE listing SET company_board_url = ?")
      .run(COMPANY_LINK);
    saveWaitingLink(database, id, OWNER_LINK, NOW);
    expect(findJobDetails(database, id)?.url).toBe(OWNER_LINK);
    insertSavedJob(database, id, NOW.toISOString());
    expect(listSavedJobs(database, "saved", { limit: 10 })[0]?.url).toBe(
      OWNER_LINK,
    );
    database.prepare("DELETE FROM owner_listing").run();
    expect(listSavedJobs(database, "saved", { limit: 10 })[0]?.url).toBe(
      COMPANY_LINK,
    );
  });

  test("does not come back for the company's link once its 48 hours are over", () => {
    readFromBoard(addAlertJob());
    const later = hoursAfter(NOW, 49);
    const entry = (url: string) => ({
      canonicalKey: KEY,
      url,
      receivedAt: later.toISOString(),
    });

    expect(isJobPostedAgain(database, entry(`${COMPANY_LINK}-2`))).toBe(true);
    expect(isJobPostedAgain(database, entry(COMPANY_LINK))).toBe(false);
    expect(
      isKnownBoardJob(
        database,
        {
          company: "Harbor & Finch",
          title: "Product Engineer",
          url: COMPANY_LINK,
          postedAt: MONTH_AGO,
        },
        later,
      ),
    ).toBe(true);
  });
});
