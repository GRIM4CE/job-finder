import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFakeHackerNewsClient } from "../fake-hacker-news-client.ts";
import { findHiringPosts } from "../read-hiring-thread.ts";
import { answeredPost, HITS, NOW, THREAD_ID } from "./hacker-news-answers.ts";

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-boards-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function publish(answer: unknown): void {
  writeFileSync(path.join(folder, "hacker-news.json"), JSON.stringify(answer));
}

describe("the fake Hacker News client", () => {
  test("gives the file's threads and each thread's posts", async () => {
    publish({
      threads: { hits: HITS },
      items: { [THREAD_ID]: { children: [answeredPost(1)] } },
    });
    const client = createFakeHackerNewsClient(folder);

    await expect(client.searchThreads()).resolves.toEqual(HITS);
    await expect(client.readPosts(THREAD_ID)).resolves.toEqual([
      answeredPost(1),
    ]);
  });

  test.each([
    ["no folder", () => createFakeHackerNewsClient(undefined)],
    ["no file in the folder", () => createFakeHackerNewsClient(folder)],
  ])("finds a thread with no post with %s", async (_what, create) => {
    await expect(findHiringPosts(create(), NOW)).resolves.toEqual([]);
  });

  test("rejects a thread the file does not hold", async () => {
    publish({ threads: { hits: HITS }, items: {} });

    await expect(
      createFakeHackerNewsClient(folder).readPosts(THREAD_ID),
    ).rejects.toThrow(/children/);
  });

  test("rejects a file with no threads and items", async () => {
    publish({});

    await expect(
      createFakeHackerNewsClient(folder).searchThreads(),
    ).rejects.toThrow(/threads and items/);
  });
});
