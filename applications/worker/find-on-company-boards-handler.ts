import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
import { findSameJobs } from "@job-finder/company-board-client/same-job";
import {
  type NewBoardFit,
  replaceBoardFits,
} from "@job-finder/database/board-fit-queries";
import type { FullBoardJob } from "@job-finder/database/board-job-queries";
import {
  findPostingsAwaitingLookup,
  type PostingAwaitingLookup,
  saveBoardRead,
} from "@job-finder/database/board-lookup-queries";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { queueListingRead } from "@job-finder/database/listing-queries";
import { LINKEDIN_ALERT_PARSER_NAME } from "@job-finder/gmail-client/alert-parsers";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { errorMessage } from "@job-finder/utilities/error-message";
import { homeCountryOf } from "./board-rules.ts";

// The most jobs kept for the owner to choose from.
const MOST_FITS = 5;

type FindOnCompanyBoardsDependencies = {
  readonly companyBoardClient: CompanyBoardClient;
};

type Found = Awaited<
  ReturnType<typeof findSameJobs<PostingAwaitingLookup>>
>[number];

function servedJobs(database: Database) {
  return findPostingsAwaitingLookup(database, LINKEDIN_ALERT_PARSER_NAME);
}

function isServed(database: Database, postingId: number): boolean {
  return servedJobs(database).some(({ id }) => id === postingId);
}

function queueServedReads(database: Database, now: Date): void {
  for (const { id } of servedJobs(database)) {
    queueListingRead(database, id, now, now);
  }
}

// Undefined when the board has no answer, which leaves the job to LinkedIn.
async function readFromBoard(
  client: CompanyBoardClient,
  row: Found["rows"][number],
): Promise<FullBoardJob | undefined> {
  try {
    const answer = await client.readJob(row);
    return answer === "gone" ? undefined : answer;
  } catch {
    return undefined;
  }
}

// Newest first by when the collection first saw a row. One with no such time
// comes after every row with one, and rows alike keep the collection's order.
function newestFitsOf(rows: Found["rows"]): readonly NewBoardFit[] {
  return rows
    .toSorted((first, second) =>
      (second.firstSeenAt ?? "").localeCompare(first.firstSeenAt ?? ""),
    )
    .slice(0, MOST_FITS)
    .map(({ url, title, company, locationText, firstSeenAt }) => ({
      url,
      title,
      company,
      location: locationText,
      firstSeenAt,
    }));
}

// The job is found when exactly one row fits it. More than one are kept, and
// none of them is guessed to be it.
async function settleJob(
  database: Database,
  client: CompanyBoardClient,
  { wanted, rows }: Found,
  now: Date,
): Promise<void> {
  const [row] = rows;
  const job = rows.length === 1 ? await readFromBoard(client, row) : undefined;
  runInTransaction(database, () => {
    if (!isServed(database, wanted.id)) {
      return;
    }
    if (rows.length > 1) {
      replaceBoardFits(database, wanted.id, newestFitsOf(rows), now);
    }
    if (job === undefined) {
      queueListingRead(database, wanted.id, now, now);
    } else {
      saveBoardRead(
        database,
        wanted.id,
        { url: row.url, job },
        now.toISOString(),
      );
    }
  });
}

// Undefined for a collection that could not be read, with why on the console.
async function searchCollection(
  client: CompanyBoardClient,
  database: Database,
  wanted: readonly PostingAwaitingLookup[],
  now: Date,
): Promise<readonly Found[] | undefined> {
  const country = homeCountryOf(readNewestBank(database));
  try {
    return await findSameJobs(client, { now, country, wanted });
  } catch (error) {
    console.error(
      `Job Finder worker could not read the collection of company boards. ${errorMessage(error)}`,
    );
    return undefined;
  }
}

// Reads each new job of a LinkedIn alert from its company's own board, and
// queues its LinkedIn read when the board gives no answer. The company's page
// is untrusted text, as any listing is.
export function createFindOnCompanyBoards({
  companyBoardClient,
}: FindOnCompanyBoardsDependencies) {
  return async function findOnCompanyBoardsTask(
    database: Database,
    now: Date,
  ): Promise<void> {
    const wanted = servedJobs(database);
    if (wanted.length === 0) {
      return;
    }
    const found = await searchCollection(
      companyBoardClient,
      database,
      wanted,
      now,
    );
    if (found === undefined) {
      runInTransaction(database, () => {
        queueServedReads(database, now);
      });
      return;
    }
    for (const search of found) {
      await settleJob(database, companyBoardClient, search, now);
    }
  };
}

// So that after the last failed try every job is with LinkedIn. It runs in the
// transaction that fails the task.
export function failFindOnCompanyBoards(database: Database, now: Date): void {
  queueServedReads(database, now);
}
