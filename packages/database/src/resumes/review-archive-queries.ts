// The lines of App quality's resume reviews that the owner archived, one batch
// for each "Archive all" (record 0152).
import { type Database, runInTransaction } from "../database-connection.ts";
import {
  type FeedbackEntry,
  feedbackEntryOf,
  listFeedbackGroups,
  listResumeFeedback,
} from "./resume-feedback-queries.ts";

export type ReviewArchive = {
  readonly id: number;
  readonly created_at: string;
  // Of the batch's lines alone, in no promised order.
  readonly entries: readonly FeedbackEntry[];
};

// It reads the list itself, so that what it sets is what the list shows now.
export function archiveResumeFeedback(database: Database, now: Date): void {
  runInTransaction(database, () => {
    const lines = listResumeFeedback(database).flatMap((entry) => entry.lines);
    if (lines.length === 0) {
      return;
    }
    const { id } = database
      .prepare(
        "INSERT INTO review_archive (created_at) VALUES (?) RETURNING id",
      )
      .get(now.toISOString()) as { id: number };
    const setArchiveOf = {
      review: database.prepare(
        "UPDATE review_finding SET archive_id = ? WHERE id = ?",
      ),
      owner: database.prepare(
        "UPDATE owner_note SET archive_id = ? WHERE id = ?",
      ),
    };
    for (const line of lines) {
      setArchiveOf[line.from].run(id, line.id);
    }
  });
}

export function restoreReviewArchive(
  database: Database,
  archiveId: number,
): void {
  runInTransaction(database, () => {
    for (const statement of [
      "UPDATE review_finding SET archive_id = NULL WHERE archive_id = ?",
      "UPDATE owner_note SET archive_id = NULL WHERE archive_id = ?",
      "DELETE FROM review_archive WHERE id = ?",
    ]) {
      database.prepare(statement).run(archiveId);
    }
  });
}

// The newest first. A batch that holds no line is left out.
export function listReviewArchives(database: Database): ReviewArchive[] {
  const groups = listFeedbackGroups(database);
  const archives = database
    .prepare(
      "SELECT id, created_at FROM review_archive ORDER BY created_at DESC, id DESC",
    )
    .all() as { id: number; created_at: string }[];
  return archives.flatMap(({ id, created_at }) => {
    const entries = groups.flatMap((group) => {
      const rows = group.filter((row) => row.archive_id === id);
      return rows.length === 0 ? [] : [feedbackEntryOf(rows, null)];
    });
    return entries.length === 0 ? [] : [{ id, created_at, entries }];
  });
}
