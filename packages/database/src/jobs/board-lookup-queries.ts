import type { Database } from "../database-connection.ts";
import { boardListingRead } from "./add-board-posting.ts";
import type { FullBoardJob } from "./board-job-queries.ts";
import { READ_LISTING_TASK_KIND, saveListingRead } from "./listing-queries.ts";
import { hasOwnerTextSql } from "./owner-text-rules.ts";
import { DISMISSED_STATUS } from "./saved-job-statuses.ts";

// Looks an alert's new jobs up on companies' own boards. The payload is empty.
// It is defined here because the mail check, outside the worker, queues it.
export const FIND_ON_COMPANY_BOARDS_TASK_KIND = "find_on_company_boards";

export type PostingAwaitingLookup = {
  readonly id: number;
  readonly title: string;
  readonly company: string;
};

const AWAITING_LOOKUP = `
  SELECT posting.id, posting.title, posting.company FROM posting
    JOIN listing ON listing.posting_id = posting.id
   WHERE posting.board IS NULL
     AND listing.read_status = 'waiting'
     AND listing.attempts = 0
     AND listing.last_error IS NULL
     AND EXISTS (
       SELECT 1 FROM sighting
        WHERE sighting.posting_id = posting.id AND sighting.source = ?)
     AND NOT ${hasOwnerTextSql("posting.id")}
     AND NOT EXISTS (
       SELECT 1 FROM saved_job
        WHERE saved_job.posting_id = posting.id AND saved_job.status = ?)
     AND NOT EXISTS (
       SELECT 1 FROM task
        WHERE task.kind = ? AND task.status IN ('queued', 'running')
          AND json_extract(task.payload, '$.postingId') = posting.id)
   ORDER BY posting.id`;

// The jobs of the parser's alerts that no one has tried to read yet.
export function findPostingsAwaitingLookup(
  database: Database,
  parserName: string,
): readonly PostingAwaitingLookup[] {
  return database
    .prepare(AWAITING_LOOKUP)
    .all(
      parserName,
      DISMISSED_STATUS,
      READ_LISTING_TASK_KIND,
    ) as PostingAwaitingLookup[];
}

// Only the listing is written, so the posting keeps what its alert gave. It
// opens no transaction: the caller does.
export function saveBoardRead(
  database: Database,
  postingId: number,
  { url, job }: { readonly url: string; readonly job: FullBoardJob },
  readAt: string,
): void {
  saveListingRead(database, postingId, boardListingRead(job), readAt);
  database
    .prepare("UPDATE listing SET company_board_url = ? WHERE posting_id = ?")
    .run(url, postingId);
}
