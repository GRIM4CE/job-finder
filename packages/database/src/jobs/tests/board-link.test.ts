import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { addBoardPosting } from "../add-board-posting.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import { saveOwnerListing, saveWaitingLink } from "../owner-listing-queries.ts";
import { insertPosting, listFeedPostings } from "../posting-queries.ts";
import { insertSavedJob, listSavedJobs } from "../saved-job-queries.ts";
import { boardPosting, JOB_LINK, NOW } from "./board-job-state.ts";
import { addReadListing } from "./saved-job-state.ts";

const OWN_LINK = "https://jobs.example.com/from-the-owner";

let database: Database;
let id: number;

beforeEach(() => {
  database = openTestDatabase();
  id = addBoardPosting(database, boardPosting(), NOW);
  insertFilterVerdict(database, {
    postingId: id,
    profileVersionId: undefined,
    rule: "closed",
    outcome: "pass",
    reason: "Passes.",
    createdAt: NOW.toISOString(),
  });
});

afterEach(() => {
  database.close();
});

function linkOnSearch() {
  const [posting] = listFeedPostings(database, "new", NOW, {
    limit: 10,
  }).postings;
  return { url: posting?.url, link_board: posting?.link_board };
}

function linkOnPage() {
  const job = findJobDetails(database, id);
  return { url: job?.url, link_board: job?.link_board };
}

const BOARDS_LINK = { url: JOB_LINK, link_board: "himalayas" };

describe("the board whose link a job shows", () => {
  test("is the board's on Search, on the job's page and on a saved job", () => {
    expect(linkOnSearch()).toEqual(BOARDS_LINK);
    expect(linkOnPage()).toEqual(BOARDS_LINK);

    insertSavedJob(database, id, NOW.toISOString());

    const [saved] = listSavedJobs(database, "saved", { limit: 10 });
    expect({ url: saved?.url, link_board: saved?.link_board }).toEqual(
      BOARDS_LINK,
    );
  });

  test("is none for a job from an alert", () => {
    const alert = insertPosting(database, {
      canonicalKey: "northwind labs|engineer",
      title: "Engineer",
      company: "Northwind Labs",
      location: undefined,
      url: OWN_LINK,
      firstSeenAt: NOW.toISOString(),
      lastSeenAt: NOW.toISOString(),
    });
    addReadListing(database, alert.id);

    expect(findJobDetails(database, alert.id)?.link_board).toBeNull();
  });

  test("is none once the owner gives a link of their own, and the job keeps its board", () => {
    saveWaitingLink(database, id, OWN_LINK, NOW);

    expect(linkOnPage()).toEqual({ url: OWN_LINK, link_board: null });
    expect(findJobDetails(database, id)?.board).toBe("himalayas");
  });

  test("stays the board's when the owner replaces the text alone", () => {
    saveOwnerListing(
      database,
      {
        postingId: id,
        readStatus: "typed",
        url: null,
        title: "Senior Frontend Engineer",
        company: "Maple Learning",
        description: "Text the owner typed.",
      },
      NOW,
    );

    expect(linkOnPage()).toEqual(BOARDS_LINK);
  });
});
