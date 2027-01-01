import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isObject, isTextList } from "@job-finder/utilities/type-checks";
import type { HimalayasClient } from "./himalayas-client.ts";

export const FAKE_ANSWER_FILE_NAME = "himalayas.json";

type FakeBoard = {
  readonly jobs: readonly unknown[];
  readonly closed: readonly string[];
};

const EMPTY_BOARD: FakeBoard = { jobs: [], closed: [] };

function readBoard(folder: string | undefined): FakeBoard {
  if (folder === undefined) {
    return EMPTY_BOARD;
  }
  const file = path.join(folder, FAKE_ANSWER_FILE_NAME);
  if (!existsSync(file)) {
    return EMPTY_BOARD;
  }
  const answer = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (!isObject(answer) || !Array.isArray(answer.jobs)) {
    throw new Error(`${FAKE_ANSWER_FILE_NAME} must hold a list of jobs.`);
  }
  return {
    jobs: answer.jobs as unknown[],
    closed: isTextList(answer.closed) ? answer.closed : [],
  };
}

// himalayas.json in the folder is an answer of the search as the API gives it,
// with an optional list "closed" of guids whose page is gone. Every search gives
// its jobs on page 1. With no folder or file there are no jobs.
export function createFakeHimalayasClient(
  folder: string | undefined,
): HimalayasClient {
  return {
    searchJobs({ page }) {
      return new Promise((resolve) => {
        resolve(page === 1 ? readBoard(folder).jobs : []);
      });
    },
    pauseBetweenSearches: () => Promise.resolve(),
    isJobClosed(guid) {
      return new Promise((resolve) => {
        resolve(readBoard(folder).closed.includes(guid));
      });
    },
  };
}
