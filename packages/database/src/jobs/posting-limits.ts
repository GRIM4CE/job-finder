import { hoursBefore } from "@job-finder/utilities/moments";

// Client code imports this file, so it must not import the database.

// The owner may raise it to 72 if too few jobs show.
export const POSTING_LIFETIME_HOURS = 48;

// A lower score is red on the badge, and puts a posting in Low scores and not
// in New.
export const LOWEST_NEW_SCORE = 60;

// A shorter description, counted without the spaces at its ends, is not read:
// it says too little to trust a score.
export const SHORTEST_READABLE_DESCRIPTION = 700;

// How old a posting is. A board may have held a job for days, so one from a
// board, or read from a company's board, counts from when the app first saw it.
// For a query that joins posting and listing.
export const POSTED_OR_SEEN_AT = `CASE WHEN posting.board IS NULL
      AND listing.company_board_url IS NULL
    THEN IFNULL(listing.posted_at, posting.first_seen_at)
    ELSE posting.first_seen_at END`;

// Posted at this moment or earlier, a posting is too old to show or score.
export function postingCutoff(now: Date): string {
  return hoursBefore(now, POSTING_LIFETIME_HOURS).toISOString();
}
