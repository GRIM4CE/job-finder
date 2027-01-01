import type { Database } from "../database-connection.ts";
import { companyKeySql } from "./owner-text-rules.ts";
import {
  type SavedJobStatus,
  STATUS_EVENT_AT_SQL,
} from "./saved-job-queries.ts";
import { LATEST_SCORE_JOIN } from "./score-queries.ts";

// Another posting of a company, with its score. The status and its time are
// null for a job that is neither saved nor dismissed.
export type ScoredCompanyJob = {
  readonly id: number;
  readonly title: string;
  readonly location: string | null;
  readonly first_seen_at: string;
  readonly can_do: number;
  readonly want_it: number;
  readonly worth_applying: number;
  readonly status: SavedJobStatus | null;
  readonly status_event_at: string | null;
};

// The scored jobs at the posting's company, the posting itself left out, newest
// first. Dismissed jobs are among them.
export function listScoredCompanyJobs(
  database: Database,
  postingId: number,
): ScoredCompanyJob[] {
  return database
    .prepare(
      `SELECT posting.id, posting.title, posting.location,
              posting.first_seen_at,
              score.can_do, score.want_it, score.worth_applying,
              saved_job.status,
              ${STATUS_EVENT_AT_SQL}
         FROM posting AS viewed
         JOIN posting
           ON ${companyKeySql("posting")} = ${companyKeySql("viewed")}
          AND posting.id <> viewed.id
         LEFT JOIN saved_job ON saved_job.posting_id = posting.id
         ${LATEST_SCORE_JOIN}
        WHERE viewed.id = ? AND score.id IS NOT NULL
        ORDER BY posting.first_seen_at DESC, posting.id DESC`,
    )
    .all(postingId) as ScoredCompanyJob[];
}
