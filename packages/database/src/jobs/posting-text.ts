import type { Database } from "../database-connection.ts";
import { findListing } from "./listing-queries.ts";
import { findOwnerListing } from "./owner-listing-queries.ts";

export type PostingText = {
  readonly description: string;
  // The owner typed it, in place of what the listing said.
  readonly isOwners: boolean;
};

// The text the filter, the read, the score and a resume take. Undefined with
// none typed and no read listing; one with no description is an empty text.
export function postingTextOf(
  database: Database,
  postingId: number,
): PostingText | undefined {
  const typed = findOwnerListing(database, postingId)?.description ?? undefined;
  if (typed !== undefined) {
    return { description: typed, isOwners: true };
  }
  const listing = findListing(database, postingId);
  return listing?.read_status === "read"
    ? { description: listing.description ?? "", isOwners: false }
    : undefined;
}
