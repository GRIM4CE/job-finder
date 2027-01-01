import { type Database, runInTransaction } from "../database-connection.ts";
import { insertDismissedJob } from "./saved-job-queries.ts";
import { DISMISSED_STATUS } from "./saved-job-statuses.ts";

const LATEST_DISMISSAL_SELECT = `
  SELECT max(status_event.at) AS dismissed_at
    FROM posting
    JOIN saved_job ON saved_job.posting_id = posting.id
    JOIN status_event ON status_event.saved_job_id = saved_job.id
   WHERE saved_job.status = '${DISMISSED_STATUS}'
     AND status_event.to_status = '${DISMISSED_STATUS}'`;

type DismissalRow = { readonly dismissed_at: string | null };

// When a job of this company and title was last dismissed. One that was brought
// back since does not count.
export function findLatestDismissal(
  database: Database,
  canonicalKey: string,
): string | undefined {
  const row = database
    .prepare(`${LATEST_DISMISSAL_SELECT} AND posting.canonical_key = ?`)
    .get(canonicalKey) as DismissalRow;
  return row.dismissed_at ?? undefined;
}

// When the job was last dismissed under an earlier posting than this one.
export function findEarlierDismissal(
  database: Database,
  postingId: number,
): string | undefined {
  const row = database
    .prepare(
      `${LATEST_DISMISSAL_SELECT}
         AND posting.id < :id
         AND posting.canonical_key =
           (SELECT canonical_key FROM posting WHERE id = :id)`,
    )
    .get({ id: postingId }) as DismissalRow;
  return row.dismissed_at ?? undefined;
}

// Dismisses the job and keeps it from coming back under any link. A posting
// that is saved or dismissed by now is left as it is.
export function dismissForGood(
  database: Database,
  postingId: number,
  at: string,
): void {
  runInTransaction(database, () => {
    const dismissed = insertDismissedJob(database, postingId, at);
    if (dismissed !== undefined) {
      database
        .prepare("UPDATE saved_job SET never_show_at = ? WHERE id = ?")
        .run(at, dismissed.id);
    }
  });
}
