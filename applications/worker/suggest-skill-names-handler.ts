import type { Database } from "@job-finder/database/database-connection";
import {
  insertSuggestedSkillNames,
  listOtherAsks,
} from "@job-finder/database/suggested-skill-name-queries";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import { SKILL_LIST_VERSION } from "@job-finder/posting-reading/skill-list";
import {
  FEWEST_NAMED_POSTINGS,
  suggestSkillNames,
} from "@job-finder/posting-reading/suggest-skill-names";

type SuggestSkillNamesDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

// The weekly grouping of the asks named "other" (record 0139). Over the budget
// the week is skipped. An error from the call, or an answer that cannot be
// used, is thrown, so the tick tries again and keeps it on the task.
export function createSuggestSkillNames({
  createClaudeClient,
  dailyCapDollars,
}: SuggestSkillNamesDependencies) {
  return async function suggestSkillNamesTask(
    database: Database,
    now: Date,
  ): Promise<void> {
    const asks = listOtherAsks(database, now);
    const postingIds = new Set(asks.map(({ postingId }) => postingId));
    if (
      postingIds.size < FEWEST_NAMED_POSTINGS ||
      isCallOverBudget(database, now, {
        isBudgetIgnored: false,
        dailyCapDollars,
      })
    ) {
      return;
    }
    const names = await suggestSkillNames(
      createClaudeClient({ database, now, postingId: undefined }),
      asks,
    );
    insertSuggestedSkillNames(database, {
      names,
      skillListVersion: SKILL_LIST_VERSION,
      suggestedAt: now.toISOString(),
    });
  };
}
