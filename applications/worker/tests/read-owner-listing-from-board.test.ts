import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
import {
  listBoardFits,
  type NewBoardFit,
  replaceBoardFits,
} from "@job-finder/database/board-fit-queries";
import type { Database } from "@job-finder/database/database-connection";
import { PAGE_GONE_MESSAGE } from "@job-finder/database/listing-errors";
import {
  findOwnerListing,
  READ_OWNER_LISTING_TASK_KIND,
  saveWaitingLink,
} from "@job-finder/database/owner-listing-queries";
import { findPostingById } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { ListingClient } from "@job-finder/job-posting-client/listing-client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createReadOwnerListing,
  failReadOwnerListing,
} from "../read-owner-listing-handler.ts";
import { runTick } from "../tick.ts";
import { companyClient, FULL_JOB, linkOf } from "./company-board-state.ts";
import { claudeStub, NOW } from "./listing-state.ts";
import {
  addNeverRead,
  drainThroughRetries,
  replace,
} from "./replaced-state.ts";

// What addNeverRead makes, with a place.
const OWN_JOB = { title: "Product Engineer", company: "Harbor & Finch" };
const OWN_PLACE = "Denver, Colorado";
const UUID = "0b7c6a52-1111-4222-8333-944455556666";
const ROW_LINK = linkOf(7);

const FIT: NewBoardFit = {
  url: ROW_LINK,
  title: "Product Engineer, Editor",
  company: "harborfinch",
  location: "Remote, United States",
  firstSeenAt: NOW.toISOString(),
};

let database: Database;
let id: number;

beforeEach(() => {
  database = openTestDatabase();
  id = addNeverRead(database);
  database.prepare("UPDATE posting SET location = ?").run(OWN_PLACE);
});

afterEach(() => {
  database.close();
});

// Reads the link as the worker does, with clients that answer nothing else.
function reading(board = companyClient()) {
  const client = {
    fetchListing: vi.fn<ListingClient["fetchListing"]>(() =>
      Promise.resolve({ kind: "gone" }),
    ),
  };
  const claude = claudeStub();
  const siteGap = {
    isHeld: () => false,
    isPaused: () => false,
    recordAsked: vi.fn(),
    recordAnswer: vi.fn(),
  };
  const handlers = {
    [READ_OWNER_LISTING_TASK_KIND]: createReadOwnerListing({
      client,
      createClaudeClient: claude.createClaudeClient,
      companyBoardClient: board,
      siteGap,
    }),
  };
  const steps = { [READ_OWNER_LISTING_TASK_KIND]: failReadOwnerListing };
  return {
    board,
    client,
    claude,
    siteGap,
    handlers,
    tick: () => runTick(database, NOW, handlers, steps),
  };
}

function give(url: string): void {
  if (!saveWaitingLink(database, id, url, NOW)) {
    throw new Error("the link was not saved");
  }
}

function queuedKinds(): string[] {
  return database
    .prepare("SELECT kind FROM task WHERE status = 'queued' ORDER BY id")
    .all()
    .map((task) => String(task.kind));
}

describe("the owner's link that is a kept row's", () => {
  test("is read from the company's board as the row gives it", async () => {
    replaceBoardFits(
      database,
      id,
      [FIT, { ...FIT, title: "Data Engineer" }],
      NOW,
    );
    give(ROW_LINK);
    const { board, client, claude, siteGap, tick } = reading();

    await tick();

    expect(board.readJob).toHaveBeenCalledExactlyOnceWith({
      url: ROW_LINK,
      title: FIT.title,
      company: FIT.company,
      locationText: FIT.location,
    });
    expect(client.fetchListing).not.toHaveBeenCalled();
    expect(claude.create).not.toHaveBeenCalled();
    expect(siteGap.recordAsked).not.toHaveBeenCalled();
    expect(siteGap.recordAnswer).not.toHaveBeenCalled();
    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "read",
      url: ROW_LINK,
      description: FULL_JOB.description,
      last_error: null,
    });
    expect(findPostingById(database, id)).toMatchObject({
      ...OWN_JOB,
      location: OWN_PLACE,
    });
    expect(listBoardFits(database, id)).toEqual([]);
    expect(queuedKinds()).toContain("filter_posting");
  });
});

describe("the owner's link with no kept row", () => {
  test.each([
    "https://job-boards.greenhouse.io/northwindlabs/jobs/4000002",
    "https://boards.greenhouse.io/northwindlabs/jobs/4000002",
    "https://job-boards.eu.greenhouse.io/northwindlabs/jobs/4000002",
  ])(
    "is read from the board of the account in it: %s",
    async (address: string) => {
      give(address);
      const { board, client, tick } = reading();

      await tick();

      expect(board.readJob).toHaveBeenCalledExactlyOnceWith({
        url: address,
        title: OWN_JOB.title,
        company: "northwindlabs",
        locationText: OWN_PLACE,
      });
      expect(client.fetchListing).not.toHaveBeenCalled();
      expect(findOwnerListing(database, id)?.read_status).toBe("read");
    },
  );

  test.each([
    `https://jobs.lever.co/harborfinch/${UUID}`,
    `https://jobs.ashbyhq.com/harborfinch/${UUID}`,
    "https://apply.workable.com/j/A1B2C3D4E5",
  ])(
    "is read from its board under the job's company: %s",
    async (address: string) => {
      give(address);
      const { board, client, tick } = reading();

      await tick();

      expect(board.readJob).toHaveBeenCalledExactlyOnceWith({
        url: address,
        title: OWN_JOB.title,
        company: OWN_JOB.company,
        locationText: OWN_PLACE,
      });
      expect(client.fetchListing).not.toHaveBeenCalled();
      expect(findOwnerListing(database, id)?.read_status).toBe("read");
    },
  );

  test.each([
    "https://harborfinch.example/careers?gh_jid=4000002",
    "https://job-boards.greenhouse.io/embed/job_app?gh_jid=4000002",
    "https://careers.example.com/jobs/1",
  ])("is read as a page: %s", async (address) => {
    give(address);
    const { board, client, tick } = reading();

    await tick();

    expect(client.fetchListing).toHaveBeenCalledExactlyOnceWith(address, NOW);
    expect(board.readJob).not.toHaveBeenCalled();
  });
});

describe("the owner's link its board gives nothing for", () => {
  test.each<[string, Error | "gone", string]>([
    ["says the job is gone", "gone", PAGE_GONE_MESSAGE],
    ["cannot be read", new Error("The board is down."), "The board is down."],
  ])(
    "ends as missing, asked once, when the board %s",
    async (_what, job, message) => {
      replaceBoardFits(database, id, [FIT], NOW);
      give(ROW_LINK);
      const { board, client, handlers } = reading(companyClient({ job }));

      await drainThroughRetries(database, handlers);

      expect(findOwnerListing(database, id)).toMatchObject({
        read_status: "missing",
        url: ROW_LINK,
        last_error: message,
      });
      expect(board.readJob).toHaveBeenCalledTimes(1);
      expect(client.fetchListing).not.toHaveBeenCalled();
      expect(listBoardFits(database, id)).toHaveLength(1);
    },
  );

  function whileReading(change: () => void) {
    const board = companyClient();
    board.readJob.mockImplementation(
      (): ReturnType<CompanyBoardClient["readJob"]> => {
        change();
        return Promise.resolve(FULL_JOB);
      },
    );
    return reading(board);
  }

  test("does not write over a link given during the read", async () => {
    give(ROW_LINK);
    const { tick } = whileReading(() => {
      give(linkOf(8));
    });

    await tick();

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "waiting",
      url: linkOf(8),
      description: null,
      last_error: null,
    });
  });

  test("does not write over a text typed during the read", async () => {
    give(ROW_LINK);
    const { tick } = whileReading(() => {
      replace(database, id);
    });

    await tick();

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "typed",
      last_error: null,
    });
  });
});
