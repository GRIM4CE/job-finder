import type { Database } from "../database-connection.ts";

type SightingRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly email_message_id: number | null;
  readonly source: string;
  readonly source_url: string | null;
  readonly location: string | null;
  readonly seen_at: string;
};

export type NewSighting = {
  readonly postingId: number;
  // Undefined for a job from a board, which no email brought.
  readonly emailMessageId: number | undefined;
  readonly source: string;
  readonly sourceUrl: string | undefined;
  readonly location: string | undefined;
  readonly seenAt: string;
};

// Returns the row for that posting and message, whether or not it was already
// there.
export function insertSighting(
  database: Database,
  sighting: NewSighting,
): SightingRow {
  database
    .prepare(
      `INSERT INTO sighting
         (posting_id, email_message_id, source, source_url, location, seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (posting_id, email_message_id) DO NOTHING`,
    )
    .run(
      sighting.postingId,
      sighting.emailMessageId ?? null,
      sighting.source,
      sighting.sourceUrl ?? null,
      sighting.location ?? null,
      sighting.seenAt,
    );
  return database
    .prepare(
      "SELECT * FROM sighting WHERE posting_id = ? AND email_message_id IS ?",
    )
    .get(sighting.postingId, sighting.emailMessageId ?? null) as SightingRow;
}

// The source of the posting's earliest sighting, undefined with none.
export function findFirstSightingSource(
  database: Database,
  postingId: number,
): string | undefined {
  const row = database
    .prepare(
      "SELECT source FROM sighting WHERE posting_id = ? ORDER BY seen_at, id LIMIT 1",
    )
    .get(postingId) as Pick<SightingRow, "source"> | undefined;
  return row?.source;
}
