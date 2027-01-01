import {
  countListingFetch,
  insertWaitingListing,
  markListingMissing,
  queueListingRead,
  recordListingError,
} from "@job-finder/database/listing-queries";
import {
  insertPosting,
  type NewPosting,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import { minutesAgo, withDatabase } from "./database-state.ts";

const MILLISECONDS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

// As the worker leaves one after a failed try: missing, or waiting for the next
// try when one is given.
export function seedFailedRead(
  newPosting: NewPosting,
  failure: {
    readonly error: string;
    readonly nextTryInMinutes?: number;
  },
): PostingRow {
  return withDatabase((database) => {
    const row = insertPosting(database, newPosting);
    const now = new Date();
    insertWaitingListing(database, row.id, now.toISOString());
    countListingFetch(database, row.id);
    if (failure.nextTryInMinutes === undefined) {
      markListingMissing(database, row.id, failure.error);
      return row;
    }
    recordListingError(database, row.id, failure.error);
    queueListingRead(
      database,
      row.id,
      new Date(
        now.getTime() + failure.nextTryInMinutes * MILLISECONDS_PER_MINUTE,
      ),
      now,
    );
    return row;
  });
}

// The source is the name of the parser that read the alert.
export function addSighting(postingId: number, source: string): void {
  withDatabase((database) =>
    database
      .prepare(
        "INSERT INTO sighting (posting_id, source, seen_at) VALUES (?, ?, ?)",
      )
      .run(postingId, source, new Date().toISOString()),
  );
}

// A failed try puts the read off. An hour ago is before any task the worker has
// scheduled since, so the next run takes this one.
export function makeReadTaskDue(): void {
  withDatabase((database) => {
    database
      .prepare(
        "UPDATE task SET run_after = ? WHERE kind = 'read_listing' AND status = 'queued'",
      )
      .run(minutesAgo(MINUTES_PER_HOUR));
  });
}
