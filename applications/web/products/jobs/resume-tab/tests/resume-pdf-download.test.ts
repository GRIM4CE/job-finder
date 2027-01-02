import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import { insertWaitingListing } from "@job-finder/database/listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import {
  findShownResume,
  finishResume,
  type ResumeHeader,
  startResume,
} from "@job-finder/database/resume-queries";
import {
  changeSavedJobStatus,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { downloadResumePdf } from "../resume-pdf-download";

const shared = vi.hoisted((): { database: unknown } => ({
  database: undefined,
}));

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInSession: () => Promise.resolve({ id: 1 }),
}));

const NOW = new Date("2026-12-10T12:00:00.000Z");
const PDF = "%PDF-of the older resume";

let database: ReturnType<typeof openTestDatabase>;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  shared.database = database;
  addBankVersionIfNewer(database, {
    fileVersion: "1.0.0",
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: "{}",
  });
  postingId = insertPosting(database, {
    canonicalKey: "northwind labs|frontend engineer",
    title: "Frontend Engineer",
    company: "Northwind Labs",
    location: "Remote",
    url: "https://jobs.example.com/1",
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  }).id;
  // A build needs the posting's text.
  insertWaitingListing(database, postingId, NOW.toISOString());
  database.exec(
    "UPDATE listing SET read_status = 'read', description = 'Build the editor.'",
  );
});

function save(): number {
  return insertSavedJob(database, postingId, NOW.toISOString())?.id ?? 0;
}

function startBuild(savedJobId: number): number {
  startResume(database, { savedJobId, now: NOW, isBudgetIgnored: false });
  return findShownResume(database, savedJobId)?.newest.id ?? 0;
}

function build(savedJobId: number, header?: ResumeHeader): void {
  finishResume(database, startBuild(savedJobId), {
    state: "built",
    content: { header, jobs: [], projects: [] },
    grade: null,
    bullets: [],
    asks: [],
    topGaps: [],
    pdf: new TextEncoder().encode(PDF),
    pageCount: 1,
    layout: { sections: [] },
    phone: null,
    builtFrom: "an-invented-fingerprint",
  });
}

function download(id = String(postingId)): Promise<Response> {
  return downloadResumePdf(id);
}

async function expectNotFound(id?: string): Promise<void> {
  const response = await download(id);

  expect(response.status).toBe(404);
  expect(await response.text()).not.toContain("%PDF");
}

describe("downloadResumePdf", () => {
  test("gives the built resume's file as a download that is not kept", async () => {
    build(save(), { name: "Sample Person", links: [] });

    const response = await download();

    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toEqual({
      "cache-control": "no-store",
      "content-disposition": 'attachment; filename="Sample-Person-Resume.pdf"',
      "content-type": "application/pdf",
    });
    expect(await response.text()).toBe(PDF);
  });

  test.each([
    ["Ada  B. O'Sample", 'attachment; filename="Ada-B-O-Sample-Resume.pdf"'],
    [
      "Zoë Example",
      "attachment; filename=\"Zo_-Example-Resume.pdf\"; filename*=UTF-8''Zo%C3%AB-Example-Resume.pdf",
    ],
    [undefined, 'attachment; filename="Resume.pdf"'],
  ])("names the file of a resume named %s", async (name, disposition) => {
    build(save(), { name, links: [] });

    const response = await download();

    expect(response.headers.get("content-disposition")).toBe(disposition);
  });

  test("gives the older resume's file while a newer build is under way", async () => {
    const savedJobId = save();
    build(savedJobId);
    startBuild(savedJobId);

    const response = await download();

    expect(findShownResume(database, savedJobId)?.newest.state).toBe(
      "building",
    );
    expect(await response.text()).toBe(PDF);
  });
});

describe("downloadResumePdf with no file to give", () => {
  test("answers 404 for a resume with no PDF", async () => {
    build(save());
    database.exec("UPDATE resume SET page_count = NULL, pdf = NULL");

    await expectNotFound();
  });

  test("answers 404 for a posting with no saved job", async () => {
    await expectNotFound();
  });

  test("answers 404 for a dismissed job", async () => {
    const savedJobId = save();
    build(savedJobId);
    changeSavedJobStatus(database, {
      savedJobId,
      postingId,
      status: "dismissed",
      at: NOW.toISOString(),
      recordedAt: NOW.toISOString(),
    });

    await expectNotFound();
  });

  test.each(["1.5", "-1", "one", "1e0"])(
    "answers 404 for the posting id %s",
    async (id) => {
      build(save());

      await expectNotFound(id);
    },
  );
});
