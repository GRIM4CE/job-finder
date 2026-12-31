// The kinds of role Claude suggests from the resume, the ones the owner
// dismissed, and the task that asks for them.
import { getNewestBankVersion } from "../bank/bank-version-queries.ts";
import { type Database, runInTransaction } from "../database-connection.ts";
import { hasOpenTask, queueOneTask } from "../mail/task-queries.ts";

export const SUGGEST_ROLES_TASK_KIND = "suggest_roles";

export type SuggestedRoleRow = {
  readonly id: number;
  readonly bank_version_id: number;
  readonly name: string;
  readonly why: string;
  readonly created_at: string;
};

export type NewSuggestedRole = {
  readonly name: string;
  readonly why: string;
};

export type DismissedRoleRow = {
  readonly id: number;
  readonly name: string;
  readonly dismissed_at: string;
};

// In the order the answer gave them, the best fit first.
export function listSuggestedRoles(
  database: Database,
  bankVersionId: number,
): SuggestedRoleRow[] {
  return database
    .prepare(
      "SELECT * FROM suggested_role WHERE bank_version_id = ? ORDER BY id",
    )
    .all(bankVersionId) as SuggestedRoleRow[];
}

export function insertSuggestedRoles(
  database: Database,
  run: {
    readonly bankVersionId: number;
    readonly roles: readonly NewSuggestedRole[];
    readonly createdAt: string;
  },
): void {
  runInTransaction(database, () => {
    const insert = database.prepare(
      `INSERT INTO suggested_role (bank_version_id, name, why, created_at)
       VALUES (?, ?, ?, ?)`,
    );
    for (const { name, why } of run.roles) {
      insert.run(run.bankVersionId, name, why, run.createdAt);
    }
  });
}

// The last dismissed first.
export function listDismissedRoles(database: Database): DismissedRoleRow[] {
  return database
    .prepare("SELECT * FROM dismissed_role ORDER BY dismissed_at DESC, id DESC")
    .all() as DismissedRoleRow[];
}

// One that is there already, in any letter case, is left as it is.
export function dismissRole(database: Database, name: string, now: Date): void {
  database
    .prepare(
      `INSERT INTO dismissed_role (name, dismissed_at) VALUES (?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .run(name, now.toISOString());
}

export function removeDismissedRole(database: Database, id: number): void {
  database.prepare("DELETE FROM dismissed_role WHERE id = ?").run(id);
}

// Queued or running.
export function hasOpenRoleSuggestionTask(database: Database): boolean {
  return hasOpenTask(database, SUGGEST_ROLES_TASK_KIND);
}

// Read here, because the profile version queries import this file.
function hasNewestPicks(database: Database): boolean {
  const newest = database
    .prepare("SELECT picks FROM profile_version ORDER BY id DESC LIMIT 1")
    .get() as { picks: string | null } | undefined;
  return newest !== undefined && newest.picks !== null;
}

// Only with a bank copy that has no suggestions and picks to read it with. A
// queued one stands for a new one.
export function queueRoleSuggestionTask(database: Database, now: Date): void {
  runInTransaction(database, () => {
    const bank = getNewestBankVersion(database);
    if (
      bank !== undefined &&
      hasNewestPicks(database) &&
      listSuggestedRoles(database, bank.id).length === 0
    ) {
      queueOneTask(database, SUGGEST_ROLES_TASK_KIND, now, {
        isBudgetIgnored: false,
      });
    }
  });
}

// The owner's Retry, which runs past the budget.
export function retryRoleSuggestionTask(database: Database, now: Date): void {
  queueOneTask(database, SUGGEST_ROLES_TASK_KIND, now, {
    isBudgetIgnored: true,
  });
}
