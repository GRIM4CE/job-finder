// The ratings of the bank's bullets against the skill list: the task that makes
// those that are missing, and its queueing at start (record 0178).
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import type { Database } from "@job-finder/database/database-connection";
import {
  insertSkillRatings,
  listSkillRatings,
  queueRatingTask,
} from "@job-finder/database/skill-rating-queries";
import {
  readNewestBank,
  readStoredBank,
} from "@job-finder/portfolio-client/stored-bank";
import {
  gradableBulletsOf,
  rateBullets,
} from "@job-finder/resume-building/grade-bullets";
import { missingRatingsOf } from "@job-finder/resume-building/skill-ratings";
import { isBudgetIgnoredBy } from "./posting-task.ts";
import type { TaskHandler } from "./tick.ts";

type RateBulletsDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

// Queues the task when the bank has a pair with no rating, and says so.
export function queueMissingRatings(database: Database, now: Date): boolean {
  const bank = readNewestBank(database);
  if (
    bank === undefined ||
    missingRatingsOf(bank, listSkillRatings(database)).length === 0
  ) {
    return false;
  }
  queueRatingTask(database, now, { isBudgetIgnored: false });
  return true;
}

// One call for the names and the bullets of the newest bank copy that lack a
// rating. Over the budget it makes none. A call that fails, or an answer that
// cannot be used, is thrown, so the tick tries again.
export function createRateBullets({
  createClaudeClient,
  dailyCapDollars,
}: RateBulletsDependencies): TaskHandler {
  return async (database, now, payload) => {
    const version = getNewestBankVersion(database);
    if (version === undefined) {
      return;
    }
    const bank = readStoredBank(version);
    const rows = findOrAddBankBullets(database, {
      bankVersionId: version.id,
      bullets: gradableBulletsOf(bank).map(({ id, text }) => ({
        key: id,
        text,
      })),
      now,
    });
    const missing = missingRatingsOf(bank, listSkillRatings(database));
    const isBudgetIgnored = isBudgetIgnoredBy(payload);
    if (
      missing.length === 0 ||
      isCallOverBudget(database, now, { isBudgetIgnored, dailyCapDollars })
    ) {
      return;
    }
    const idsByKey = new Map(rows.map((row) => [row.bullet_key, row.id]));
    const ratings = await rateBullets(
      createClaudeClient({ database, now, postingId: undefined }),
      {
        skills: [...new Set(missing.map(({ skill }) => skill))],
        bullets: [...new Set(missing.map(({ bullet }) => bullet))].map(
          ({ id, text }) => ({ id: idsByKey.get(id) ?? 0, text }),
        ),
      },
    );
    insertSkillRatings(database, ratings, now);
  };
}
