import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  deleteBoardFits,
  findBoardFit,
  listBoardFits,
  type NewBoardFit,
  replaceBoardFits,
} from "../board-fit-queries.ts";
import { saveListingRead } from "../listing-queries.ts";
import { saveOwnerListing, saveWaitingLink } from "../owner-listing-queries.ts";
import { addNeverRead, replace } from "./replaced-state.ts";

const NOW = new Date("2026-12-10T09:00:00.000Z");
const LINK = "https://job-boards.greenhouse.io/northwindlabs/jobs/4000002";

const FIT: NewBoardFit = {
  url: LINK,
  title: "Frontend Engineer",
  company: "northwindlabs",
  location: "Remote, United States",
  firstSeenAt: "2026-12-08T09:00:00.000Z",
};
const BARE_FIT: NewBoardFit = {
  ...FIT,
  title: "Web Engineer",
  location: undefined,
  firstSeenAt: undefined,
};

let database: Database;
let postingId: number;
let otherId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = addNeverRead(database);
  otherId = addNeverRead(database, "other");
});

afterEach(() => {
  database.close();
});

function titlesOf(id: number): string[] {
  return listBoardFits(database, id).map(({ title }) => title);
}

describe("the rows kept for a posting", () => {
  test("are listed as given and in the order given, one link or not", () => {
    replaceBoardFits(database, postingId, [FIT, BARE_FIT], NOW);

    const stored = {
      posting_id: postingId,
      url: LINK,
      company: "northwindlabs",
      created_at: NOW.toISOString(),
    };
    expect(listBoardFits(database, postingId)).toMatchObject([
      {
        ...stored,
        title: "Frontend Engineer",
        location: "Remote, United States",
        first_seen_at: "2026-12-08T09:00:00.000Z",
      },
      {
        ...stored,
        title: "Web Engineer",
        location: null,
        first_seen_at: null,
      },
    ]);
  });

  test("take the place of the posting's rows, and of no other's", () => {
    replaceBoardFits(database, postingId, [FIT, BARE_FIT], NOW);
    replaceBoardFits(database, otherId, [FIT], NOW);

    replaceBoardFits(database, postingId, [BARE_FIT], NOW);

    expect(titlesOf(postingId)).toEqual(["Web Engineer"]);
    expect(titlesOf(otherId)).toEqual(["Frontend Engineer"]);
  });

  test("are found by id, and not for another posting", () => {
    replaceBoardFits(database, postingId, [FIT, BARE_FIT], NOW);
    const [, second] = listBoardFits(database, postingId);

    expect(findBoardFit(database, postingId, second.id)).toMatchObject({
      title: "Web Engineer",
    });
    expect(findBoardFit(database, otherId, second.id)).toBeUndefined();
  });

  test("are deleted for one posting alone", () => {
    replaceBoardFits(database, postingId, [FIT], NOW);
    replaceBoardFits(database, otherId, [FIT], NOW);

    deleteBoardFits(database, postingId);

    expect(titlesOf(postingId)).toEqual([]);
    expect(titlesOf(otherId)).toEqual(["Frontend Engineer"]);
  });
});

describe("the rows of a posting that is read", () => {
  beforeEach(() => {
    replaceBoardFits(database, postingId, [FIT, BARE_FIT], NOW);
  });

  test("are gone after its listing is read", () => {
    saveListingRead(
      database,
      postingId,
      {
        reader: "built_in",
        isOpen: true,
        locationText: undefined,
        salaryMinimumCents: undefined,
        salaryMaximumCents: undefined,
        salaryPeriod: undefined,
        salaryCurrency: undefined,
        description: "Build the editor.",
        industry: undefined,
        postedAt: undefined,
      },
      NOW.toISOString(),
    );

    expect(titlesOf(postingId)).toEqual([]);
  });

  test("are gone after the owner's link is read", () => {
    saveOwnerListing(
      database,
      {
        postingId,
        url: LINK,
        title: "Frontend Engineer",
        company: "Northwind Labs",
        description: "Build the editor.",
        readStatus: "read",
      },
      NOW,
    );

    expect(titlesOf(postingId)).toEqual([]);
  });

  test("are gone after the owner types the posting", () => {
    replace(database, postingId);

    expect(titlesOf(postingId)).toEqual([]);
  });

  test("stay while a link waits", () => {
    saveWaitingLink(database, postingId, LINK, NOW);

    expect(titlesOf(postingId)).toEqual(["Frontend Engineer", "Web Engineer"]);
  });
});
