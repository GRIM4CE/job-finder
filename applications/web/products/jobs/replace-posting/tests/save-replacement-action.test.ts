import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { insertSavedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { saveReplacement } from "../save-replacement-action";

const shared = vi.hoisted((): { database: unknown; redirected: string[] } => ({
  database: undefined,
  redirected: [],
}));

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
vi.mock("next/navigation", () => ({
  redirect: (address: string) => shared.redirected.push(address),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInAction: () => Promise.resolve({ id: 1 }),
}));

const SEEN_AT = "2026-12-10T09:30:00.000Z";

let database: ReturnType<typeof openTestDatabase>;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  shared.database = database;
  shared.redirected.length = 0;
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

function press(fields: Record<string, string>) {
  const formData = new FormData();
  const all = {
    postingId: String(postingId),
    page: "3",
    title: "Senior Frontend Engineer",
    company: "Northwind Labs",
    description: "Build the editor.",
    ...fields,
  };
  for (const [name, value] of Object.entries(all)) {
    formData.set(name, value);
  }
  return saveReplacement(undefined, formData);
}

describe("saveReplacement", () => {
  test("saves and goes to the job's page with the list's page", async () => {
    await press({});
    expect(findOwnerListing(database, postingId)?.description).toBe(
      "Build the editor.",
    );
    expect(shared.redirected).toEqual([`/jobs/${String(postingId)}?page=3`]);
  });

  test("goes to the job's page when the save is refused", async () => {
    insertSavedJob(database, postingId, SEEN_AT);
    await press({});
    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(shared.redirected).toEqual([`/jobs/${String(postingId)}?page=3`]);
  });

  test("sent in place, saves as it does from a page and goes nowhere", async () => {
    await expect(press({ inPlace: "true" })).resolves.toBeUndefined();
    expect(findOwnerListing(database, postingId)).toMatchObject({
      read_status: "typed",
      description: "Build the editor.",
    });
    expect(shared.redirected).toEqual([]);
  });

  test("sent in place, goes nowhere for a job saved since", async () => {
    insertSavedJob(database, postingId, SEEN_AT);
    await expect(press({ inPlace: "true" })).resolves.toBeUndefined();
    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(shared.redirected).toEqual([]);
  });

  test("stays, with what was typed, when a field is empty", async () => {
    const state = await press({ title: " " });
    expect(state?.typed.title).toBe(" ");
    expect(state?.message).toBe(
      "Fill in the title, the company and the description.",
    );
    expect(findOwnerListing(database, postingId)).toBeUndefined();
    expect(shared.redirected).toEqual([]);
  });
});
