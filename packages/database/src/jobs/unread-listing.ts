import type { ListingReadStatus } from "./listing-queries.ts";

type ReadFields = {
  readonly read_status: ListingReadStatus | null;
  readonly last_error: string | null;
};

type UnreadFields = {
  readonly read_status: "waiting" | "missing";
  readonly last_error: string;
};

// Unread is a listing that failed at least one try; a missing one always has its
// error. The browser bundle reaches this file, so it imports no database code.
export function isUnread<Listing extends ReadFields>(
  listing: Listing,
): listing is Listing & UnreadFields {
  return (
    listing.read_status === "missing" ||
    (listing.read_status === "waiting" && listing.last_error !== null)
  );
}
