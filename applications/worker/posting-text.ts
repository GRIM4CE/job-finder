import type { Database } from "@job-finder/database/database-connection";
import { findListing } from "@job-finder/database/listing-queries";
import { postingTextOf } from "@job-finder/database/posting-text";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { listingRowDetails } from "./listing-row-details.ts";

// The listing row's facts with the text in use. A listing that was never read
// has no other fact. Undefined with no listing row or no text.
export function postingDetailsOf(
  database: Database,
  postingId: number,
): { details: ListingDetails; isOwners: boolean } | undefined {
  const listing = findListing(database, postingId);
  const text = postingTextOf(database, postingId);
  if (listing === undefined || text === undefined) {
    return undefined;
  }
  const { description, isOwners } = text;
  return {
    details: { ...listingRowDetails(listing), description },
    isOwners,
  };
}
