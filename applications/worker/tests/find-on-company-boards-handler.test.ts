import { spawnSync } from "node:child_process";
import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
import { listBoardFits } from "@job-finder/database/board-fit-queries";
import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import { insertEmailMessage } from "@job-finder/database/email-message-queries";
import { findListing } from "@job-finder/database/listing-queries";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { ParsedPosting } from "@job-finder/gmail-client/alert-parser";
import { recordParsedPostings } from "@job-finder/gmail-client/record-parsed-postings";
import { minutesBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createFindOnCompanyBoards,
  failFindOnCompanyBoards,
} from "../find-on-company-boards-handler.ts";
import { createReadListing } from "../read-listing-handler.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import { NOW } from "./board-state.ts";
import {
  collectionRow,
  companyClient,
  FULL_JOB,
  linkOf,
} from "./company-board-state.ts";
import { clientWith, dependenciesFor, tasksOf } from "./listing-state.ts";
import { connectAccount } from "./message-state.ts";
import {
  createWorkerFolder,
  removeWorkerFolder,
  WORKER,
  workerEnvironment,
} from "./worker-process.ts";

const ALERT_LINK = "https://www.linkedin.com/jobs/view/9000000001/";
const OTHER_LINK = "https://www.linkedin.com/jobs/view/9000000002/";
const HOME = { city: "Springfield", region: "IL", countryCode: "US" };
const STALE_HOURS = 73;
const LONG_AGO = "2026-12-01T12:00:00.000Z";
const TEST_TIMEOUT_MILLISECONDS = 40_000;
const NOT_GZIPPED = Buffer.from("not gzipped");

const JOB: ParsedPosting = {
  title: "Frontend Engineer",
  company: "Maple Learning",
  location: "United States (Remote)",
  url: ALERT_LINK,
};
const DESIGN_JOB: ParsedPosting = {
  ...JOB,
  title: "Design Engineer",
  url: OTHER_LINK,
};
const DESIGN_ROW = collectionRow(2, { title: DESIGN_JOB.title });

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  connectAccount(database);
  storeBank(database, HOME);
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

// As the mail check stores an alert: the posting ids are 1, 2 and so on.
function receive(
  postings: readonly ParsedPosting[],
  parserName = "linkedin_alert",
  target: Database = database,
): void {
  const { id } = insertEmailMessage(target, {
    mailAccountId: 1,
    providerMessageId: parserName,
    receivedAt: NOW.toISOString(),
    fromAddress: "alerts@example.test",
    subject: "Jobs",
    raw: new Uint8Array(),
    parseStatus: "parsed",
    parser: parserName,
    parseError: undefined,
    createdAt: NOW.toISOString(),
  });
  recordParsedPostings(
    target,
    {
      emailMessageId: id,
      parserName,
      receivedAt: NOW.toISOString(),
      postings,
    },
    NOW,
  );
}

function goneListingClient() {
  const gone = { gone: true };
  return clientWith({ [ALERT_LINK]: gone, [OTHER_LINK]: gone }, {});
}

function lookUp(companyBoardClient: CompanyBoardClient): Promise<void> {
  return createFindOnCompanyBoards({ companyBoardClient })(database, NOW);
}

// Ticks the look-up and the LinkedIn reads until neither has a task due.
async function tickUntilIdle(
  companyBoardClient: CompanyBoardClient,
  listingClient = goneListingClient(),
) {
  const handlers: TaskHandlers = {
    find_on_company_boards: createFindOnCompanyBoards({ companyBoardClient }),
    read_listing: createReadListing(dependenciesFor(listingClient)),
  };
  let outcome = await runTick(database, NOW, handlers);
  while (outcome === "done") {
    outcome = await runTick(database, NOW, handlers);
  }
  expect(outcome).toBe("idle");
  return listingClient;
}

function readsQueuedFor(target: Database = database): unknown[] {
  return tasksOf(target).map(
    (task) => (JSON.parse(task.payload) as { postingId: number }).postingId,
  );
}

function boardUrlOf(postingId: number): string | null | undefined {
  return findListing(database, postingId)?.company_board_url;
}

describe("a job that fits one row", () => {
  test("is read from its company's board and never asked of LinkedIn", async () => {
    receive([JOB]);
    const client = companyClient({ files: [[collectionRow(1)]] });

    const listingClient = await tickUntilIdle(client);

    expect(client.readJob).toHaveBeenCalledExactlyOnceWith({
      url: linkOf(1),
      title: "Frontend Engineer",
      company: "maplelearning",
      locationText: "Remote, United States",
      firstSeenAt: minutesBefore(NOW, 1).toISOString(),
    });
    expect(findListing(database, 1)).toMatchObject({
      read_status: "read",
      description: FULL_JOB.description,
      location_text: FULL_JOB.locationText,
      salary_minimum_cents: FULL_JOB.salary?.minimumCents,
      salary_maximum_cents: FULL_JOB.salary?.maximumCents,
      posted_at: FULL_JOB.postedAt,
      company_board_url: linkOf(1),
    });
    expect(
      database
        .prepare("SELECT status FROM task WHERE kind = 'filter_posting'")
        .all(),
    ).toMatchObject([{ status: "queued" }]);
    expect(listingClient.fetchListing).not.toHaveBeenCalled();
    expect(readsQueuedFor()).toEqual([]);
  });

  test("is read with no link in its alert", async () => {
    receive([JOB]);
    database.prepare("UPDATE posting SET url = NULL").run();

    await lookUp(companyClient({ files: [[collectionRow(1)]] }));

    expect(boardUrlOf(1)).toBe(linkOf(1));
  });

  test("is read with another job of the task that fits the same row", async () => {
    receive([JOB, { ...JOB, title: "Front-End Engineer", url: OTHER_LINK }]);
    const client = companyClient({ files: [[collectionRow(1)]] });

    await lookUp(client);

    expect([boardUrlOf(1), boardUrlOf(2)]).toEqual([linkOf(1), linkOf(1)]);
    expect(client.readJob).toHaveBeenCalledTimes(2);
  });

  test("is not read again by a second run, which leaves the collection unread", async () => {
    receive([JOB]);
    const client = companyClient({ files: [[collectionRow(1)]] });

    await lookUp(client);
    await lookUp(client);

    expect(client.readManifest).toHaveBeenCalledTimes(1);
    expect(client.readJob).toHaveBeenCalledTimes(1);
  });

  test("is left alone when the owner dismisses it while its board is asked", async () => {
    receive([JOB, DESIGN_JOB]);
    const client = companyClient({
      files: [[collectionRow(1), DESIGN_ROW]],
    });
    client.readJob.mockImplementation(({ url }) => {
      const isFirst = url === linkOf(1);
      insertDismissedJob(database, isFirst ? 1 : 2, NOW.toISOString());
      return Promise.resolve(isFirst ? FULL_JOB : "gone");
    });

    await lookUp(client);

    expect(findListing(database, 1)?.read_status).toBe("waiting");
    expect(readsQueuedFor()).toEqual([]);
  });
});

describe("a job the boards give no answer for", () => {
  test("is asked of LinkedIn as before with no row that fits", async () => {
    receive([JOB]);
    const client = companyClient({ files: [[DESIGN_ROW]] });

    const listingClient = await tickUntilIdle(client);

    expect(client.readJob).not.toHaveBeenCalled();
    expect(listingClient.fetchListing).toHaveBeenCalledExactlyOnceWith(
      ALERT_LINK,
      NOW,
    );
  });

  test("is asked of LinkedIn with two rows that fit in the home country", async () => {
    receive([JOB]);
    const client = companyClient({
      files: [[collectionRow(1), collectionRow(2)]],
    });

    await lookUp(client);

    expect(client.readJob).not.toHaveBeenCalled();
    expect(readsQueuedFor()).toEqual([1]);
    expect(boardUrlOf(1)).toBeNull();
    const kept = {
      posting_id: 1,
      title: "Frontend Engineer",
      company: "maplelearning",
      location: "Remote, United States",
    };
    expect(listBoardFits(database, 1)).toMatchObject(
      [
        { ...kept, url: linkOf(1), first_seen_at: minutesBefore(NOW, 1) },
        { ...kept, url: linkOf(2), first_seen_at: minutesBefore(NOW, 2) },
      ].map((row) => ({
        ...row,
        first_seen_at: row.first_seen_at.toISOString(),
      })),
    );
  });

  const ONE_ELSEWHERE = [
    collectionRow(1, { location: "Berlin, Germany" }),
    collectionRow(2),
  ];

  test("is read from the other board row when one names only another country", async () => {
    receive([JOB]);

    await lookUp(companyClient({ files: [ONE_ELSEWHERE] }));

    expect(boardUrlOf(1)).toBe(linkOf(2));
    expect(readsQueuedFor()).toEqual([]);
  });

  test("keeps both rows with no copy of the resume bank", async () => {
    database.prepare("DELETE FROM bank_version").run();
    receive([JOB]);

    await lookUp(companyClient({ files: [ONE_ELSEWHERE] }));

    expect(boardUrlOf(1)).toBeNull();
    expect(readsQueuedFor()).toEqual([1]);
  });

  test.each([
    ["says the job is gone", () => Promise.resolve("gone" as const)],
    ["cannot be read", () => Promise.reject(new Error("Down."))],
  ])(
    "is asked of LinkedIn when its board %s, and the next job is read",
    async (_what, answer) => {
      receive([JOB, DESIGN_JOB]);
      const client = companyClient({
        files: [[collectionRow(1), DESIGN_ROW]],
      });
      client.readJob.mockImplementationOnce(answer);

      await lookUp(client);

      expect(readsQueuedFor()).toEqual([1]);
      expect([boardUrlOf(1), boardUrlOf(2)]).toEqual([null, linkOf(2)]);
    },
  );
});

function keptLinksOf(postingId: number): string[] {
  return listBoardFits(database, postingId).map(({ url }) => url);
}

describe("a job that fits more than one row", () => {
  function untimedRow(id: number) {
    return collectionRow(id, { first_seen: null });
  }

  test.each([
    [
      "the five newest of seven",
      [7, 3, 1, 6, 4, 2, 5].map((id) => collectionRow(id)),
      [1, 2, 3, 4, 5],
    ],
    [
      "a row with no time last",
      [
        untimedRow(11),
        collectionRow(3),
        untimedRow(12),
        collectionRow(1),
        collectionRow(4),
        untimedRow(13),
        collectionRow(2),
      ],
      [1, 2, 3, 4, 11],
    ],
  ])("keeps %s", async (_what, rows, ids) => {
    receive([JOB]);

    await lookUp(companyClient({ files: [rows] }));

    expect(keptLinksOf(1)).toEqual(ids.map((id) => linkOf(id)));
  });

  test("keeps the same rows once when it is run twice", async () => {
    receive([JOB]);
    const client = companyClient({
      files: [[collectionRow(1), collectionRow(2)]],
    });

    await lookUp(client);
    await lookUp(client);

    expect(keptLinksOf(1)).toEqual([linkOf(1), linkOf(2)]);
  });

  test("keeps none for a job dismissed while another job's board is asked", async () => {
    receive([DESIGN_JOB, JOB]);
    const client = companyClient({
      files: [[DESIGN_ROW, collectionRow(1), collectionRow(3)]],
    });
    client.readJob.mockImplementation(() => {
      insertDismissedJob(database, 2, NOW.toISOString());
      return Promise.resolve(FULL_JOB);
    });

    await lookUp(client);

    expect(keptLinksOf(2)).toEqual([]);
  });
});

describe("the look-up with no job to serve", () => {
  test("does not read the collection for another alert's job", async () => {
    receive([JOB], "built_in_alert");
    const client = companyClient({ files: [[collectionRow(1)]] });

    await lookUp(client);

    expect(client.readManifest).not.toHaveBeenCalled();
    expect(boardUrlOf(1)).toBeNull();
  });
});

describe("the look-up when the collection cannot be read", () => {
  test.each([
    [
      "a second file cannot be unzipped",
      { files: [[collectionRow(1)], NOT_GZIPPED] },
      "incorrect header check",
    ],
    [
      "it is out of date",
      { files: [[collectionRow(1)]], age: STALE_HOURS },
      "The collection of company boards is out of date.",
    ],
  ])(
    "sends every job to LinkedIn and ends done when %s",
    async (_what, answers, reason) => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      receive([JOB, DESIGN_JOB]);
      const client = companyClient(answers);
      const handlers = {
        find_on_company_boards: createFindOnCompanyBoards({
          companyBoardClient: client,
        }),
      };

      expect(await runTick(database, NOW, handlers)).toBe("done");

      expect(readsQueuedFor()).toEqual([1, 2]);
      expect(client.readJob).not.toHaveBeenCalled();
      expect(logged).toHaveBeenCalledExactlyOnceWith(
        `Job Finder worker could not read the collection of company boards. ${reason}`,
      );

      await lookUp(client);

      expect(readsQueuedFor()).toEqual([1, 2]);
    },
  );
});

describe("the failure step of the look-up", () => {
  test("queues the LinkedIn read of every job still served, and none twice", () => {
    receive([JOB, DESIGN_JOB]);
    receive([{ ...JOB, title: "Data Engineer" }], "built_in_alert");
    insertDismissedJob(database, 2, NOW.toISOString());

    failFindOnCompanyBoards(database, NOW);
    failFindOnCompanyBoards(database, NOW);

    // The third posting's read is the one its own alert queued.
    expect(readsQueuedFor()).toEqual([3, 1]);
  });

  test(
    "runs in the real worker when it stopped in each try of the look-up",
    () => {
      const worker = createWorkerFolder();
      const setUp = openDatabase(worker.databasePath);
      receive([JOB], "linkedin_alert", setUp);
      setUp
        .prepare(
          `UPDATE task SET status = 'running', attempts = 3, locked_until = ?
            WHERE kind = 'find_on_company_boards'`,
        )
        .run(LONG_AGO);
      setUp.close();

      spawnSync(process.execPath, [WORKER, "once"], {
        env: workerEnvironment(worker),
      });

      const after = openDatabase(worker.databasePath);
      expect(readsQueuedFor(after)).toEqual([1]);
      after.close();
      removeWorkerFolder(worker);
    },
    TEST_TIMEOUT_MILLISECONDS,
  );
});
