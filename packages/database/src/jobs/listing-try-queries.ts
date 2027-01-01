import type { Database } from "../database-connection.ts";

export type ListingTryOutcome = "read" | "refused" | "gone" | "failed";

export type ListingTryRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly site: string;
  readonly try_number: number;
  readonly outcome: ListingTryOutcome;
  readonly status: number | null;
  readonly answer_bytes: number | null;
  readonly retry_after: string | null;
  readonly tried_at: string;
};

export type NewListingTry = {
  readonly postingId: number;
  readonly site: string;
  readonly tryNumber: number;
  readonly outcome: ListingTryOutcome;
  // These three are a refusal's.
  readonly status?: number;
  readonly answerBytes?: number;
  readonly retryAfter?: string;
  readonly triedAt: string;
};

// It opens no transaction: the caller does.
export function insertListingTry(
  database: Database,
  newListingTry: NewListingTry,
): ListingTryRow {
  return database
    .prepare(
      `INSERT INTO listing_try
         (posting_id, site, try_number, outcome, status, answer_bytes,
          retry_after, tried_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      newListingTry.postingId,
      newListingTry.site,
      newListingTry.tryNumber,
      newListingTry.outcome,
      newListingTry.status ?? null,
      newListingTry.answerBytes ?? null,
      newListingTry.retryAfter ?? null,
      newListingTry.triedAt,
    ) as ListingTryRow;
}
