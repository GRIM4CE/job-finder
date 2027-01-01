import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import { isObject } from "@job-finder/utilities/type-checks";
import type { FetchedListing, ListingClient } from "./listing-client.ts";

export const FIXTURE_FOLDER = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "test-fixtures",
  "listings",
);
const TABLE_FILE_NAME = "listings.json";
const HTTP_UNAVAILABLE = 503;

type Table = Readonly<Record<string, unknown>>;

function readTable(folder: string): Table {
  const table = JSON.parse(
    readFileSync(path.join(folder, TABLE_FILE_NAME), "utf8"),
  ) as unknown;
  if (!isObject(table)) {
    throw new Error(`${TABLE_FILE_NAME} must hold an object.`);
  }
  return table;
}

function answerFor(
  folder: string,
  address: string,
  entry: unknown,
): FetchedListing {
  const fields = isObject(entry) ? entry : {};
  if ("page" in fields && typeof fields.page === "string") {
    return {
      kind: "page",
      html: readFileSync(path.join(folder, fields.page), "utf8"),
    };
  }
  if ("gone" in fields && fields.gone === true) {
    return { kind: "gone" };
  }
  if ("refused" in fields && fields.refused === true) {
    return {
      kind: "refused",
      reason: siteAnsweredMessage(HTTP_UNAVAILABLE),
      retryAfter: undefined,
      status: HTTP_UNAVAILABLE,
      answerBytes: 0,
    };
  }
  throw new Error(
    `The entry for ${address} in ${TABLE_FILE_NAME} is none of page, gone or refused.`,
  );
}

// For tests and local development. An address the table does not list rejects,
// so a missing fixture fails the test loudly.
export function createFakeListingClient(
  folder: string = FIXTURE_FOLDER,
): ListingClient {
  return {
    fetchListing(address) {
      return new Promise((resolve) => {
        const table = readTable(folder);
        if (!Object.hasOwn(table, address)) {
          throw new Error(
            `The fake listing client has no entry for ${address} in ${TABLE_FILE_NAME}.`,
          );
        }
        resolve(answerFor(folder, address, table[address]));
      });
    },
  };
}
