import { gzipSync } from "node:zlib";
import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
import { createFakeCompanyBoardClient } from "@job-finder/company-board-client/fake-company-board-client";
import type { Database } from "@job-finder/database/database-connection";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter, minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createCheckCompanyBoards } from "../check-company-boards-handler.ts";
import { runTick } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import { addPerson, addProfile, boardJobs, NOW, PICKS } from "./board-state.ts";
import {
  collectionRow,
  companyClient,
  insertKnownPosting,
  linkOf,
} from "./company-board-state.ts";

const MOST_NEW_JOBS = 200;
const HOURS_PER_DAY = 24;
const STALE_HOURS = 73;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function tickCheck(companyBoardClient: CompanyBoardClient, now: Date = NOW) {
  return runTick(database, now, {
    check_company_boards: createCheckCompanyBoards({ companyBoardClient }),
  });
}

function checkTasks(): unknown[] {
  return database
    .prepare(
      "SELECT status, attempts, run_after, last_error FROM task WHERE kind = 'check_company_boards' ORDER BY id",
    )
    .all()
    .map((row) => ({ ...row }));
}

function queuedSortCount(): number {
  return database
    .prepare("SELECT 1 FROM task WHERE kind = 'sort_board_job'")
    .all().length;
}

function storedLinks(): unknown[] {
  return boardJobs(database).map((job) => job.url);
}

// What Search shows.
function shownOnSearch() {
  return listFeedPostings(database, "new", NOW, { limit: 10 });
}

function rows(from: number, count: number) {
  return Array.from({ length: count }, (_, index) =>
    collectionRow(from + index),
  );
}

describe("the check of companies' boards in the worker's tick", () => {
  test("runs once a day", async () => {
    addPerson(database);
    const client = companyClient();

    expect(await tickCheck(client)).toBe("done");
    expect(await tickCheck(client, hoursAfter(NOW, 1))).toBe("idle");
    const almost = minutesAfter(hoursAfter(NOW, HOURS_PER_DAY), -1);
    expect(await tickCheck(client, almost)).toBe("idle");
    expect(client.readManifest).toHaveBeenCalledTimes(1);

    const nextDay = hoursAfter(NOW, HOURS_PER_DAY);
    expect(await tickCheck(client, nextDay)).toBe("done");
    expect(client.readManifest).toHaveBeenCalledTimes(2);
  });

  test("stores each kept job of every file as waiting, with no text, and queues its sort", async () => {
    addPerson(database);
    const client = companyClient({
      files: [
        [
          collectionRow(2),
          collectionRow(3, { location: "Berlin, Germany" }),
          collectionRow(4, { title: "Sales Manager" }),
        ],
        [collectionRow(1, { location: null })],
      ],
    });

    await tickCheck(client);

    expect(boardJobs(database)).toEqual([
      expect.objectContaining({
        board: "company_board",
        board_key: linkOf(1),
        url: linkOf(1),
        title: "Frontend Engineer",
        company: "maplelearning",
        location_text: null,
        description: null,
        posted_at: null,
        state: "waiting",
      }),
      expect.objectContaining({
        url: linkOf(2),
        location_text: "Remote, United States",
      }),
    ]);
    expect(queuedSortCount()).toBe(2);
    expect(client.readJob).not.toHaveBeenCalled();
  });

  test("stores 200 new jobs at most, the newest first, and none twice", async () => {
    addPerson(database);
    // The oldest come first in the files.
    const all = rows(1, MOST_NEW_JOBS + 50).toReversed();
    const client = companyClient({ files: [all] });

    await tickCheck(client);

    expect(storedLinks()).toEqual(rows(1, MOST_NEW_JOBS).map((row) => row.url));
    expect(queuedSortCount()).toBe(MOST_NEW_JOBS);

    await tickCheck(client, hoursAfter(NOW, HOURS_PER_DAY));

    expect(storedLinks()).toEqual(
      rows(1, MOST_NEW_JOBS + 50).map((row) => row.url),
    );
    expect(queuedSortCount()).toBe(MOST_NEW_JOBS + 50);
  });

  test.each([
    ["no profile version", () => undefined],
    [
      "no picks",
      () => {
        addProfile(database, null);
        storeBank(database);
      },
    ],
    [
      "both picked lists empty",
      () => {
        addProfile(database, {
          ...PICKS,
          rolesWanted: [],
          technologiesWanted: [],
        });
        storeBank(database);
      },
    ],
    [
      "no copy of the resume bank",
      () => {
        addProfile(database);
      },
    ],
  ])("ends done and asks nothing with %s", async (_what, arrange) => {
    arrange();
    const client = companyClient({ files: [[collectionRow(1)]] });

    expect(await tickCheck(client)).toBe("done");

    expect(client.readManifest).not.toHaveBeenCalled();
    expect(client.readChunk).not.toHaveBeenCalled();
    expect(boardJobs(database)).toEqual([]);
  });

  test("ends done with nothing found when the fake has no file", async () => {
    addPerson(database);

    expect(await tickCheck(createFakeCompanyBoardClient(undefined))).toBe(
      "done",
    );

    expect(boardJobs(database)).toEqual([]);
  });

  test.each([
    [
      "a stale collection",
      { files: [[collectionRow(1)]], age: STALE_HOURS },
      "The collection of company boards is out of date.",
    ],
    [
      "a second file that cannot be unzipped",
      { files: [[collectionRow(1)], Buffer.from("not gzipped")] },
      "incorrect header check",
    ],
    [
      "a second file that cannot be cut into rows",
      { files: [[collectionRow(1)], gzipSync('[{"title":')] },
      "is not a list of rows",
    ],
  ])(
    "fails on %s, stores nothing, changes nothing on Search and tries three times",
    async (_what, answers, message) => {
      addPerson(database);
      insertKnownPosting(database);
      const before = shownOnSearch();
      const client = companyClient(answers);

      expect(await tickCheck(client)).toBe("failed");
      expect(await tickCheck(client, minutesAfter(NOW, 1))).toBe("failed");
      expect(await tickCheck(client, minutesAfter(NOW, 2))).toBe("failed");

      expect(boardJobs(database)).toEqual([]);
      expect(queuedSortCount()).toBe(0);
      expect(shownOnSearch()).toEqual(before);
      expect(before.postings).toHaveLength(1);
      expect(checkTasks()).toEqual([
        expect.objectContaining({
          status: "failed",
          attempts: 3,
          last_error: expect.stringContaining(message) as string,
        }),
      ]);

      // The next check is a day after the last try.
      expect(await tickCheck(client, minutesAfter(NOW, 3))).toBe("idle");
      expect(checkTasks()).toContainEqual(
        expect.objectContaining({
          status: "queued",
          run_after: hoursAfter(
            minutesAfter(NOW, 2),
            HOURS_PER_DAY,
          ).toISOString(),
        }),
      );
    },
  );
});
