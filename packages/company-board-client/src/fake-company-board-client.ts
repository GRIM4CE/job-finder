import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import type { FullBoardJob } from "@job-finder/database/board-job-queries";
import { isObject } from "@job-finder/utilities/type-checks";
import type { CompanyBoardClient } from "./company-board-client.ts";

export const FAKE_ANSWER_FILE_NAME = "company-boards.json";
const FAKE_CHUNK_NAME = "jobs_chunk_0.json.gz";

type FakeBoard = {
  readonly lastUpdated: unknown;
  readonly rows: readonly unknown[];
  // Under a row's url, the full job, or "gone".
  readonly jobs: Readonly<Record<string, unknown>>;
};

// A collection made now with no rows, so that a check with nothing to read ends
// done.
function emptyBoard(): FakeBoard {
  return { lastUpdated: new Date().toISOString(), rows: [], jobs: {} };
}

function readBoard(folder: string | undefined): FakeBoard {
  if (folder === undefined) {
    return emptyBoard();
  }
  const file = path.join(folder, FAKE_ANSWER_FILE_NAME);
  if (!existsSync(file)) {
    return emptyBoard();
  }
  const answer = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (
    !isObject(answer) ||
    !Array.isArray(answer.rows) ||
    !isObject(answer.jobs)
  ) {
    throw new Error(`${FAKE_ANSWER_FILE_NAME} must hold rows and jobs.`);
  }
  return {
    lastUpdated: answer.lastUpdated,
    rows: answer.rows as unknown[],
    jobs: answer.jobs,
  };
}

async function* gzippedRows(
  rows: readonly unknown[],
): AsyncGenerator<Uint8Array> {
  yield await Promise.resolve(gzipSync(JSON.stringify(rows)));
}

// company-boards.json in the folder holds "lastUpdated", "rows" as the
// collection has them, and "jobs". A url with no job is gone.
export function createFakeCompanyBoardClient(
  folder: string | undefined,
): CompanyBoardClient {
  return {
    readManifest() {
      return new Promise((resolve) => {
        const { lastUpdated } = readBoard(folder);
        resolve({ last_updated: lastUpdated, chunks: [FAKE_CHUNK_NAME] });
      });
    },
    readChunk() {
      return new Promise((resolve) => {
        resolve(gzippedRows(readBoard(folder).rows));
      });
    },
    readJob({ url }) {
      return new Promise((resolve) => {
        const { jobs } = readBoard(folder);
        resolve(
          Object.hasOwn(jobs, url) ? (jobs[url] as FullBoardJob) : "gone",
        );
      });
    },
  };
}
