import type { Database } from "@job-finder/database/database-connection";
import { findLatestCacheUse } from "@job-finder/database/model-call-queries";
import { SCORE_POSTING_TASK_KIND } from "@job-finder/database/score-queries";
import { hasDueTask } from "@job-finder/database/task-queries";
import { minutesAfter } from "@job-finder/utilities/moments";

// Anthropic keeps the cache for five minutes from its last use. One less, so
// that a slow call does not miss it.
const RECENT_USE_MINUTES = 4;

// Storing the start of the prompt costs more than sending it once, so a score
// stores it only when another is likely to read it: one is due now, or the
// last one used the cache a moment ago and this one may end a batch.
export function isScoreCacheUsed(database: Database, now: Date): boolean {
  if (hasDueTask(database, SCORE_POSTING_TASK_KIND, now)) {
    return true;
  }
  const lastUse = findLatestCacheUse(database, "scoring");
  return (
    lastUse !== undefined &&
    now < minutesAfter(new Date(lastUse), RECENT_USE_MINUTES)
  );
}
