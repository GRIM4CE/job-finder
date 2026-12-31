import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import type { Database } from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import { findLatestProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  insertSuggestedRoles,
  listDismissedRoles,
  listSuggestedRoles,
} from "@job-finder/database/suggested-role-queries";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import { readStoredBank } from "@job-finder/portfolio-client/stored-bank";
import { suggestRoles } from "@job-finder/posting-scoring/suggest-roles";
import { isBudgetIgnoredBy } from "./posting-task.ts";
import type { TaskHandler } from "./tick.ts";

type SuggestRolesDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

// Undefined when there is no bank copy or no picks, or the copy has its
// suggestions already.
function pendingSuggestionOf(database: Database) {
  const version = getNewestBankVersion(database);
  const profile = findLatestProfileVersion(database);
  const picks = profile === undefined ? undefined : picksOf(profile);
  return version === undefined ||
    picks === undefined ||
    listSuggestedRoles(database, version.id).length > 0
    ? undefined
    : { version, picks };
}

// One call for the newest bank copy, so safe to run twice. Over the budget it
// ends done with no call, and About you offers Retry. A call that
// fails, or an answer that cannot be used, is thrown, so the tick tries again.
export function createSuggestRoles({
  createClaudeClient,
  dailyCapDollars,
}: SuggestRolesDependencies): TaskHandler {
  return async (database, now, payload) => {
    const pending = pendingSuggestionOf(database);
    const isBudgetIgnored = isBudgetIgnoredBy(payload);
    if (
      pending === undefined ||
      isCallOverBudget(database, now, { isBudgetIgnored, dailyCapDollars })
    ) {
      return;
    }
    const roles = await suggestRoles(
      createClaudeClient({ database, now, postingId: undefined }),
      {
        picks: pending.picks,
        bank: readStoredBank(pending.version),
        dismissed: listDismissedRoles(database).map(({ name }) => name),
      },
    );
    insertSuggestedRoles(database, {
      bankVersionId: pending.version.id,
      roles,
      createdAt: now.toISOString(),
    });
  };
}
