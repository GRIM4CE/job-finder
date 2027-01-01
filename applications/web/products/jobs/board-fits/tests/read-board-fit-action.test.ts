import {
  listBoardFits,
  replaceBoardFits,
} from "@job-finder/database/board-fit-queries";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { insertSavedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { readBoardFit } from "../read-board-fit-action";

const shared = vi.hoisted(
  (): {
    database: unknown;
    redirected: string[];
    refreshed: number;
    isSignedIn: boolean;
  } => ({
    database: undefined,
    redirected: [],
    refreshed: 0,
    isSignedIn: true,
  }),
);

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
vi.mock("next/navigation", () => ({
  redirect: (address: string) => shared.redirected.push(address),
}));
vi.mock("next/cache", () => ({
  revalidatePath: () => {
    shared.refreshed += 1;
  },
}));
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInAction: () =>
    Promise.resolve(shared.isSignedIn ? { id: 1 } : undefined),
}));

const SEEN_AT = "2026-12-10T09:30:00.000Z";
const LINK = "https://boards.greenhouse.io/northwindlabs/jobs/4000002";

let database: ReturnType<typeof openTestDatabase>;
let postingId: number;
let fitId: number;

function addPosting(key: string): number {
  return insertPosting(database, {
    canonicalKey: `northwind labs|${key}`,
    title: "Frontend Engineer",
    company: "Northwind Labs",
    location: "Remote",
    url: undefined,
    firstSeenAt: SEEN_AT,
    lastSeenAt: SEEN_AT,
  }).id;
}

function addFit(id: number): number {
  const fit = {
    url: LINK,
    title: "Frontend Engineer",
    company: "northwindlabs",
    location: undefined,
    firstSeenAt: undefined,
  };
  replaceBoardFits(database, id, [fit], new Date(SEEN_AT));
  return listBoardFits(database, id)[0].id;
}

beforeEach(() => {
  database = openTestDatabase();
  shared.database = database;
  shared.redirected.length = 0;
  shared.refreshed = 0;
  shared.isSignedIn = true;
  postingId = addPosting("frontend engineer");
  fitId = addFit(postingId);
});

function press(chosen: number = fitId) {
  const formData = new FormData();
  formData.set("postingId", String(postingId));
  formData.set("fitId", String(chosen));
  return readBoardFit(undefined, formData);
}

function queuedTasks() {
  return database
    .prepare("SELECT kind, payload FROM task")
    .all()
    .map((task) => ({ ...task }));
}

function storedNothing(): void {
  expect(findOwnerListing(database, postingId)).toBeUndefined();
  expect(queuedTasks()).toEqual([]);
}

describe("readBoardFit", () => {
  test("stores the row's link as waiting, queues its read and stays", async () => {
    await press();

    expect(findOwnerListing(database, postingId)).toMatchObject({
      read_status: "waiting",
      url: LINK,
    });
    expect(queuedTasks()).toEqual([
      {
        kind: "read_owner_listing",
        payload: JSON.stringify({ postingId, ignoreBudget: true }),
      },
    ]);
    expect(shared.refreshed).toBeGreaterThan(0);
    expect(shared.redirected).toEqual([]);
  });

  test.each([
    ["of another posting", () => addFit(addPosting("web engineer"))],
    ["that does not exist", () => 999],
  ])("stores nothing for a row %s, and redraws", async (_what, chosen) => {
    await press(chosen());

    storedNothing();
    expect(shared.refreshed).toBeGreaterThan(0);
  });

  test("stores nothing for a saved job", async () => {
    insertSavedJob(database, postingId, SEEN_AT);

    await press();

    storedNothing();
  });

  test("stores nothing with no session", async () => {
    shared.isSignedIn = false;

    await press();

    storedNothing();
  });
});
