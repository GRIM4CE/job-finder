import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isObject } from "@job-finder/utilities/type-checks";
import type { HackerNewsClient } from "./hacker-news-client.ts";

export const FAKE_ANSWER_FILE_NAME = "hacker-news.json";

type FakeBoard = {
  readonly threads: unknown;
  readonly items: Readonly<Record<string, unknown>>;
};

// A hiring thread with no post, so that a check with nothing to read ends done.
const EMPTY_BOARD: FakeBoard = {
  threads: {
    hits: [
      {
        objectID: "0",
        title: "Ask HN: Who is hiring?",
        created_at: "1970-01-01T00:00:00.000Z",
      },
    ],
  },
  items: { "0": { children: [] } },
};

function readBoard(folder: string | undefined): FakeBoard {
  if (folder === undefined) {
    return EMPTY_BOARD;
  }
  const file = path.join(folder, FAKE_ANSWER_FILE_NAME);
  if (!existsSync(file)) {
    return EMPTY_BOARD;
  }
  const answer = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (!isObject(answer) || !isObject(answer.items)) {
    throw new Error(`${FAKE_ANSWER_FILE_NAME} must hold threads and items.`);
  }
  return { threads: answer.threads, items: answer.items };
}

function listOf(answer: unknown, field: string): Promise<readonly unknown[]> {
  const list = isObject(answer) ? answer[field] : undefined;
  return Array.isArray(list)
    ? Promise.resolve(list as unknown[])
    : Promise.reject(
        new Error(`${FAKE_ANSWER_FILE_NAME} holds no list of ${field}.`),
      );
}

// hacker-news.json in the folder holds "threads", an answer of the search, and
// "items", each thread's answer under its objectID, both as the API gives them.
export function createFakeHackerNewsClient(
  folder: string | undefined,
): HackerNewsClient {
  return {
    async searchThreads() {
      return listOf(readBoard(folder).threads, "hits");
    },
    async readPosts(threadId) {
      return listOf(readBoard(folder).items[threadId], "children");
    },
  };
}
