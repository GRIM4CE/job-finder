import type { Database } from "@job-finder/database/database-connection";
import { findListing } from "@job-finder/database/listing-queries";
import {
  queuePostedTimeRead,
  savePostedTime,
} from "@job-finder/database/posted-time-queries";
import { findPostingById } from "@job-finder/database/posting-queries";
import type { ListingClient } from "@job-finder/job-posting-client/listing-client";
import {
  readerNameFor,
  readListing,
} from "@job-finder/job-posting-client/read-listing";
import { LAST_TRY, nextTryAt } from "./listing-retries.ts";
import type { SiteGap } from "./site-gap.ts";

type PostedTimeTask = { readonly postingId: number; readonly tries: number };

function postedTimeTaskOf(payload: unknown): PostedTimeTask {
  const fields = typeof payload === "object" && payload !== null ? payload : {};
  const postingId = "postingId" in fields ? fields.postingId : undefined;
  const tries = "tries" in fields ? fields.tries : undefined;
  if (typeof postingId !== "number" || typeof tries !== "number") {
    throw new Error("The read_posted_time payload is incomplete.");
  }
  return { postingId, tries };
}

// Undefined when the time is known by now, which makes a second run do nothing,
// or when no reader knows the site.
function addressToAsk(
  database: Database,
  postingId: number,
): string | undefined {
  const listing = findListing(database, postingId);
  const url = findPostingById(database, postingId)?.url ?? undefined;
  return listing?.posted_at !== null ||
    url === undefined ||
    readerNameFor(url) === undefined
    ? undefined
    : url;
}

// Only the posted time is stored: the rest of the listing has been filtered and
// scored as it was read. A page that is gone or gives no time changes nothing,
// and the card keeps "Seen".
export function createReadPostedTime({
  client,
  siteGap,
}: {
  readonly client: ListingClient;
  readonly siteGap?: SiteGap;
}) {
  return async function readPostedTimeTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const { postingId, tries } = postedTimeTaskOf(payload);
    const address = addressToAsk(database, postingId);
    if (address === undefined) {
      return;
    }
    siteGap?.recordAsked(address);
    const fetched = await client.fetchListing(address, now);
    siteGap?.recordAnswer(address, fetched);
    if (fetched.kind === "page") {
      const postedAt = readListing(address, fetched.html, now)?.postedAt;
      if (postedAt !== undefined) {
        savePostedTime(database, postingId, postedAt.toISOString());
      }
      return;
    }
    const triesNow = tries + 1;
    if (fetched.kind === "refused" && triesNow < LAST_TRY) {
      queuePostedTimeRead(
        database,
        { postingId, tries: triesNow },
        nextTryAt(triesNow, fetched.retryAfter, now),
        now,
      );
    }
  };
}
