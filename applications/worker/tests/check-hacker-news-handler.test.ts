import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { createFakeHackerNewsClient } from "@job-finder/hacker-news-client/fake-hacker-news-client";
import type { HackerNewsClient } from "@job-finder/hacker-news-client/hacker-news-client";
import { createRealHackerNewsClient } from "@job-finder/hacker-news-client/real-hacker-news-client";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createCheckHackerNews } from "../check-hacker-news-handler.ts";
import { runTick } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import { addPerson, addProfile, boardJobs, NOW, PICKS } from "./board-state.ts";
import { answeredPost, hoursAgo, threadClient } from "./hacker-news-state.ts";

const TOO_MANY_REQUESTS = 429;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function tickCheck(hackerNewsClient: HackerNewsClient, now: Date = NOW) {
  return runTick(database, now, {
    check_hacker_news: createCheckHackerNews({ hackerNewsClient }),
  });
}

function checkTasks(): unknown[] {
  return database
    .prepare(
      "SELECT status, attempts, run_after, last_error FROM task WHERE kind = 'check_hacker_news' ORDER BY id",
    )
    .all()
    .map((row) => ({ ...row }));
}

function sortTasks(): unknown[] {
  return database
    .prepare("SELECT payload FROM task WHERE kind = 'sort_board_job'")
    .all()
    .map((row) => row.payload);
}

describe("the check of Hacker News in the worker's tick", () => {
  test("fails on an answer of 429, stores nothing and is tried again", async () => {
    addPerson(database);
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("", { status: TOO_MANY_REQUESTS })),
    );

    expect(await tickCheck(createRealHackerNewsClient())).toBe("failed");

    expect(boardJobs(database)).toEqual([]);
    expect(sortTasks()).toEqual([]);
    expect(checkTasks()).toEqual([
      {
        status: "queued",
        attempts: 1,
        run_after: minutesAfter(NOW, 1).toISOString(),
        last_error: expect.stringContaining("429") as string,
      },
    ]);
  });

  test("fails when no hiring thread is listed", async () => {
    addPerson(database);
    const client = threadClient(
      [answeredPost(1)],
      "Ask HN: Who wants to be hired? (December 2026)",
    );

    expect(await tickCheck(client)).toBe("failed");

    expect(boardJobs(database)).toEqual([]);
    expect(checkTasks()).toEqual([
      expect.objectContaining({ status: "queued", attempts: 1 }),
    ]);
  });

  test("ends done with nothing found when the fake has no file", async () => {
    addPerson(database);
    const folder = mkdtempSync(path.join(tmpdir(), "job-finder-no-board-"));

    expect(await tickCheck(createFakeHackerNewsClient(folder))).toBe("done");

    rmSync(folder, { recursive: true, force: true });
    expect(boardJobs(database)).toEqual([]);
    expect(checkTasks()[0]).toMatchObject({ status: "done" });
  });

  test.each([
    ["no profile", () => storeBank(database)],
    [
      "a profile with no picks",
      () => {
        storeBank(database);
        addProfile(database, null);
      },
    ],
    [
      "both picked lists empty",
      () => {
        storeBank(database);
        addProfile(database, {
          ...PICKS,
          rolesWanted: [],
          technologiesWanted: [],
        });
      },
    ],
    ["no copy of the resume bank", () => addProfile(database)],
  ])("ends done and asks nothing with %s", async (_what, seed) => {
    seed();
    const client = threadClient([answeredPost(1)]);

    expect(await tickCheck(client)).toBe("done");

    expect(client.searchThreads).not.toHaveBeenCalled();
    expect(client.readPosts).not.toHaveBeenCalled();
    expect(boardJobs(database)).toEqual([]);
  });

  test("stores each top-level post with a wanted word as text, to be sorted", async () => {
    addPerson(database);
    const reply = answeredPost(105, { text: "Frontend Engineer, still open?" });

    await tickCheck(
      threadClient([
        answeredPost(101, {
          text: "Larkspur Labs | Remote<p>Hiring a <i>Frontend</i> Engineer &amp; a manager.",
          children: [reply],
        }),
        answeredPost(102, { author: null, text: null }),
        answeredPost(103, { created_at: hoursAgo(24 * 7 + 1) }),
        answeredPost(104, { text: "Larkspur Labs is hiring an accountant." }),
      ]),
    );

    expect(boardJobs(database)).toEqual([
      expect.objectContaining({
        board: "hacker_news",
        board_key: "101",
        url: "https://news.ycombinator.com/item?id=101",
        title: null,
        company: null,
        location_text: null,
        salary_maximum_cents: null,
        description:
          "Larkspur Labs | Remote\nHiring a Frontend Engineer & a manager.",
        posted_at: hoursAgo(1),
        found_at: NOW.toISOString(),
        state: "waiting",
      }),
    ]);
    expect(sortTasks()).toEqual(['{"boardJobId":1}']);
  });

  test("stores a post once, and runs again 4 hours later", async () => {
    addPerson(database);
    const client = threadClient([answeredPost(101)]);
    await tickCheck(client);
    await tickCheck(client, minutesAfter(NOW, 1));
    expect(checkTasks()).toEqual([
      expect.objectContaining({ status: "done" }),
      expect.objectContaining({
        status: "queued",
        run_after: minutesAfter(NOW, 240).toISOString(),
      }),
    ]);

    await tickCheck(client, minutesAfter(NOW, 240));

    expect(client.searchThreads).toHaveBeenCalledTimes(2);
    expect(boardJobs(database)).toHaveLength(1);
    expect(sortTasks()).toHaveLength(1);
  });
});
