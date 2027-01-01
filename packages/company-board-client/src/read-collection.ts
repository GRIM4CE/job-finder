// The collection's files, read one at a time: each is unzipped and cut into rows
// as it arrives, so none is ever held whole.
import { pipeline } from "node:stream";
import { createGunzip } from "node:zlib";
import { daysBefore } from "@job-finder/utilities/moments";
import { isObject, isTextList } from "@job-finder/utilities/type-checks";
import type { CompanyBoardClient } from "./company-board-client.ts";
import { type HomeCountry, homeOf, type KeptRow, keepRow } from "./keep-row.ts";
import { cutRows } from "./row-stream.ts";

const STALE_DAYS = 3;
export const STALE_COLLECTION_MESSAGE =
  "The collection of company boards is out of date.";

function manifestOf(answer: unknown) {
  const lastUpdated =
    isObject(answer) && typeof answer.last_updated === "string"
      ? Date.parse(answer.last_updated)
      : Number.NaN;
  if (
    !isObject(answer) ||
    !isTextList(answer.chunks) ||
    Number.isNaN(lastUpdated)
  ) {
    throw new Error("The collection of company boards has no list of files.");
  }
  return { lastUpdated, chunks: answer.chunks };
}

// An error on the way, from the source or the unzipping, is thrown to whoever
// reads the bytes, so the pipeline's own callback has nothing to do.
function unzipped(
  source: AsyncIterable<Uint8Array>,
): AsyncIterable<Uint8Array> {
  return pipeline(source, createGunzip(), () => undefined);
}

// Every row of every file, a file asked for only once the one before has ended.
export async function* readCollection(
  client: CompanyBoardClient,
  now: Date,
): AsyncGenerator<unknown> {
  const { lastUpdated, chunks } = manifestOf(await client.readManifest());
  if (lastUpdated < daysBefore(now, STALE_DAYS).getTime()) {
    throw new Error(STALE_COLLECTION_MESSAGE);
  }
  for (const fileName of chunks) {
    yield* cutRows(unzipped(await client.readChunk(fileName)));
  }
}

export type CollectionSearch = {
  readonly now: Date;
  // Undefined with no home, which keeps every place.
  readonly country: HomeCountry | undefined;
};

// The rows the free rules keep, those first seen last first.
export async function findCompanyBoardJobs(
  client: CompanyBoardClient,
  { now, country }: CollectionSearch,
): Promise<readonly KeptRow[]> {
  const rules = { now, home: homeOf(country) };
  const kept: KeptRow[] = [];
  for await (const row of readCollection(client, now)) {
    const job = keepRow(row, rules);
    if (job !== undefined) {
      kept.push(job);
    }
  }
  return kept.toSorted((first, second) => second.firstSeen - first.firstSeen);
}
