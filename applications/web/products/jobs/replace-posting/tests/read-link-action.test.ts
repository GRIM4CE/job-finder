import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { insertSavedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { readLink } from "../read-link-action";

const shared = vi.hoisted(
  (): {
    database: unknown;
    redirected: string[];
    isSignedIn: boolean;
  } => ({ database: undefined, redirected: [], isSignedIn: true }),
);

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
vi.mock("next/navigation", () => ({
  redirect: (address: string) => shared.redirected.push(address),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInAction: () =>
    Promise.resolve(shared.isSignedIn ? { id: 1 } : undefined),
}));

const SEEN_AT = "2026-12-10T09:30:00.000Z";
const LINK = "https://careers.example.com/jobs/7";

let database: ReturnType<typeof openTestDatabase>;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  shared.database = database;
  shared.redirected.length = 0;
  shared.isSignedIn = true;
  postingId = insertPosting(database, {
    canonicalKey: "northwind labs|frontend engineer",
    title: "Frontend Engineer",
    company: "Northwind Labs",
    location: "Remote",
    url: "https://jobs.example.com/1",
    firstSeenAt: SEEN_AT,
    lastSeenAt: SEEN_AT,
  }).id;
});

function press(link: string, fields: Record<string, string> = {}) {
  const formData = new FormData();
  formData.set("postingId", String(postingId));
  formData.set("page", "3");
  formData.set("link", link);
  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }
  return readLink(undefined, formData);
}

function queuedCount(): unknown {
  return database.prepare("SELECT count(*) AS count FROM task").get()?.count;
}

describe("readLink", () => {
  test("stores the link as waiting, queues its read and stays", async () => {
    await expect(press(` ${LINK} `)).resolves.toBeUndefined();

    expect(findOwnerListing(database, postingId)).toMatchObject({
      read_status: "waiting",
      url: LINK,
    });
    expect(queuedCount()).toBe(1);
    expect(shared.redirected).toEqual([]);
  });

  test("saves and queues nothing for an address that is not https", async () => {
    await expect(press("http://careers.example.com/")).resolves.toEqual({
      typed: "http://careers.example.com/",
      message: "Enter a link that starts with https://.",
    });

    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(queuedCount()).toBe(0);
  });

  test("goes to the job's page when the link is refused for the job", async () => {
    insertSavedJob(database, postingId, SEEN_AT);

    await press(LINK);

    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(shared.redirected).toEqual([`/jobs/${String(postingId)}?page=3`]);
  });

  test("sent in place, stores the link as it does from a page", async () => {
    await expect(press(LINK, { inPlace: "true" })).resolves.toBeUndefined();

    expect(findOwnerListing(database, postingId)).toMatchObject({
      read_status: "waiting",
      url: LINK,
    });
    expect(queuedCount()).toBe(1);
    expect(shared.redirected).toEqual([]);
  });

  test("sent in place, goes nowhere for a job saved since", async () => {
    insertSavedJob(database, postingId, SEEN_AT);

    await expect(press(LINK, { inPlace: "true" })).resolves.toBeUndefined();

    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(queuedCount()).toBe(0);
    expect(shared.redirected).toEqual([]);
  });

  test("does nothing without a session", async () => {
    shared.isSignedIn = false;

    await press(LINK);

    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(queuedCount()).toBe(0);
  });
});
