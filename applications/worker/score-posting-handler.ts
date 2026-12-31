import type { Database } from "@job-finder/database/database-connection";
import { hasFilteredVerdict } from "@job-finder/database/filter-verdict-queries";
import { hasOpenDeepReadTask } from "@job-finder/database/deep-read-queries";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import { isScoreOutdated } from "@job-finder/database/owner-text-rules";
import {
  findPostingById,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import {
  isPostingDismissed,
  isPostingSaved,
} from "@job-finder/database/saved-job-queries";
import {
  findLatestScore,
  insertScore,
  replaceScore,
  SCORE_POSTING_TASK_KIND,
} from "@job-finder/database/score-queries";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import { ownerHomeOf } from "@job-finder/portfolio-client/owner-home";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import {
  scorePosting,
  SCORING_MODEL,
} from "@job-finder/posting-scoring/score-posting";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { hasOpenPostingTask } from "@job-finder/database/task-queries";
import { type PostingTask, readPostingTask } from "./posting-task.ts";
import { postingDetailsOf } from "./posting-text.ts";
import { scoringReadOf } from "./scoring-read.ts";

type ScorePostingDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

type PendingScore = {
  readonly posting: PostingRow;
  readonly details: ListingDetails;
  readonly profile: ProfileVersionRow;
  // Writes over a score made for an earlier text.
  readonly save: typeof insertScore;
};

// A dismissed posting is not scored, and neither is a filtered one unless it is
// saved: the owner can ask for that score (record 0092).
function isLeftOut(database: Database, postingId: number): boolean {
  return (
    isPostingDismissed(database, postingId) ||
    (hasFilteredVerdict(database, postingId) &&
      !isPostingSaved(database, postingId))
  );
}

// The new text of a replaced posting is filtered or read first, and the end of
// the read queues its score.
function isTextBeingPrepared(database: Database, postingId: number): boolean {
  return (
    hasOpenPostingTask(database, FILTER_POSTING_TASK_KIND, postingId) ||
    hasOpenDeepReadTask(database, postingId)
  );
}

// Undefined when there is nothing to score: no text, a posting left out, or a
// new text that is still to be filtered or read.
function scorablePostingOf(database: Database, postingId: number) {
  const found = postingDetailsOf(database, postingId);
  const posting = findPostingById(database, postingId);
  if (
    found === undefined ||
    posting === undefined ||
    isLeftOut(database, postingId) ||
    (found.isOwners && isTextBeingPrepared(database, postingId))
  ) {
    return undefined;
  }
  return { posting, details: found.details };
}

// With no profile version it throws, so the task is tried again and then fails.
// Over budget the task ends done with no score, which the New card reads as
// skipped (record 0082).
function pendingScoreOf(
  database: Database,
  now: Date,
  task: PostingTask,
  dailyCapDollars: number,
): PendingScore | undefined {
  const scorable = scorablePostingOf(database, task.postingId);
  if (scorable === undefined) {
    return undefined;
  }
  const profile = findLatestProfileVersion(database);
  if (profile === undefined) {
    throw new Error("No profile to score against.");
  }
  const isRescore = isScoreOutdated(database, task.postingId);
  const isScored =
    !isRescore &&
    findLatestScore(database, task.postingId)?.profile_version_id ===
      profile.id;
  const isOverBudget = isCallOverBudget(database, now, {
    isBudgetIgnored: task.isBudgetIgnored,
    dailyCapDollars,
  });
  return isScored || isOverBudget
    ? undefined
    : { ...scorable, profile, save: isRescore ? replaceScore : insertScore };
}

// The posting's text, its read and the profile are untrusted input to the
// prompt (record 0004). An error from the call is thrown, so the tick tries
// again. The call is made outside any transaction.
export function createScorePosting({
  createClaudeClient,
  dailyCapDollars,
}: ScorePostingDependencies) {
  return async function scorePostingTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const task = readPostingTask(payload, SCORE_POSTING_TASK_KIND);
    const pending = pendingScoreOf(database, now, task, dailyCapDollars);
    if (pending === undefined) {
      return;
    }
    const { posting, details, profile, save } = pending;
    const score = await scorePosting(
      createClaudeClient({ database, now, postingId: task.postingId }),
      {
        posting,
        details,
        profile,
        home: ownerHomeOf(readNewestBank(database)),
        read: scoringReadOf(database, task.postingId, now),
      },
    );
    save(database, {
      postingId: task.postingId,
      profileVersionId: profile.id,
      canDo: score.canDo,
      wantIt: score.wantIt,
      worthApplying: score.worthApplying,
      reasons: score.reasons,
      summary: score.summary,
      summarySections: score.summarySections,
      basis: "full_description",
      model: SCORING_MODEL,
      createdAt: now.toISOString(),
    });
  };
}
