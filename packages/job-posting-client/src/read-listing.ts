import { readBuiltInListing } from "./built-in-reader.ts";
import { readLinkedinListing } from "./linkedin-listing.ts";
import type { ListingDetails, ListingReaderName } from "./listing-details.ts";

type Reader = {
  readonly name: ListingReaderName;
  readonly isForHost: (host: string) => boolean;
  readonly read: (html: string, now: Date) => ListingDetails | undefined;
};

const BUILT_IN_HOST = "builtin.com";
const LINKEDIN_HOST = "www.linkedin.com";

const READERS: readonly Reader[] = [
  {
    name: "built_in",
    isForHost: (host) => host === BUILT_IN_HOST,
    read: readBuiltInListing,
  },
  {
    name: "linkedin",
    isForHost: (host) => host === LINKEDIN_HOST,
    read: readLinkedinListing,
  },
];

function readerFor(address: string): Reader | undefined {
  try {
    const { hostname } = new URL(address);
    return READERS.find((reader) => reader.isForHost(hostname));
  } catch {
    return undefined;
  }
}

export function readerNameFor(address: string): ListingReaderName | undefined {
  return readerFor(address)?.name;
}

export function readListing(
  address: string,
  html: string,
  now: Date = new Date(),
): ListingDetails | undefined {
  return readerFor(address)?.read(html, now);
}
