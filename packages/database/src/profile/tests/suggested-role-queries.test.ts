import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addBankVersionIfNewer } from "../../bank/bank-version-queries.ts";
import type { Database } from "../../database-connection.ts";
import { claimDueTask, completeTask } from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import type { ProfilePicks } from "../profile-picks.ts";
import { insertProfileVersion } from "../profile-version-queries.ts";
import {
  dismissRole,
  hasOpenRoleSuggestionTask,
  insertSuggestedRoles,
  listDismissedRoles,
  listSuggestedRoles,
  queueRoleSuggestionTask,
  removeDismissedRole,
  retryRoleSuggestionTask,
  SUGGEST_ROLES_TASK_KIND,
} from "../suggested-role-queries.ts";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const LATER = new Date("2026-12-31T10:00:00.000Z");

const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend"],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addBank(fileVersion = "1.0.0"): number {
  addBankVersionIfNewer(database, {
    fileVersion,
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: "{}",
  });
  const row = database
    .prepare("SELECT max(id) AS id FROM bank_version")
    .get() as { id: number };
  return row.id;
}

function saveVersion(picks: ProfilePicks | undefined = PICKS): void {
  insertProfileVersion(database, {
    body: "Ten years of web products.",
    minimumSalaryCents: undefined,
    picks,
    createdAt: NOW.toISOString(),
  });
}

function suggestionTasks() {
  return database
    .prepare("SELECT status, payload FROM task WHERE kind = ? ORDER BY id")
    .all(SUGGEST_ROLES_TASK_KIND)
    .map((row) => ({ ...row }));
}

function storeRoles(bankVersionId: number): void {
  insertSuggestedRoles(database, {
    bankVersionId,
    roles: [
      { name: "Product engineer", why: "You shipped a product." },
      { name: "Growth engineer", why: "You ran experiments." },
    ],
    createdAt: NOW.toISOString(),
  });
}

describe("suggested roles", () => {
  test("are those of one bank copy, in the order they were given", () => {
    const first = addBank();
    const second = addBank("2.0.0");
    storeRoles(first);

    expect(listSuggestedRoles(database, first).map((row) => row.name)).toEqual([
      "Product engineer",
      "Growth engineer",
    ]);
    expect(listSuggestedRoles(database, second)).toEqual([]);
  });
});

describe("queueing suggest_roles", () => {
  test("a first save of picks queues one task, and a second save adds none", () => {
    addBank();

    saveVersion();
    saveVersion();

    expect(suggestionTasks()).toEqual([{ status: "queued", payload: "{}" }]);
    expect(hasOpenRoleSuggestionTask(database)).toBe(true);
  });

  test("a save with no bank copy queues none", () => {
    saveVersion();

    expect(suggestionTasks()).toEqual([]);
  });

  test("a save with no picks queues none", () => {
    addBank();

    insertProfileVersion(database, {
      body: "Ten years of web products.",
      minimumSalaryCents: undefined,
      createdAt: NOW.toISOString(),
    });

    expect(suggestionTasks()).toEqual([]);
  });

  test("a save with suggestions for the newest copy queues none", () => {
    storeRoles(addBank());

    saveVersion();

    expect(suggestionTasks()).toEqual([]);
  });

  test("a newer copy with no suggestions queues one again", () => {
    storeRoles(addBank());
    addBank("2.0.0");

    saveVersion();

    expect(suggestionTasks()).toHaveLength(1);
  });

  test("a running task does not stand for a new one", () => {
    addBank();
    saveVersion();
    claimDueTask(database, NOW, [SUGGEST_ROLES_TASK_KIND]);

    queueRoleSuggestionTask(database, LATER);

    expect(suggestionTasks().map((task) => task.status)).toEqual([
      "running",
      "queued",
    ]);
  });

  test("a finished task leaves none open", () => {
    addBank();
    saveVersion();
    const task = claimDueTask(database, NOW, [SUGGEST_ROLES_TASK_KIND]);
    if (task === undefined) {
      throw new Error("No task was claimed.");
    }

    completeTask(database, task, NOW);

    expect(hasOpenRoleSuggestionTask(database)).toBe(false);
  });

  test("a Retry queues one that runs past the budget", () => {
    retryRoleSuggestionTask(database, NOW);

    expect(suggestionTasks()).toEqual([
      { status: "queued", payload: '{"ignoreBudget":true}' },
    ]);
  });
});

describe("dismissed roles", () => {
  test("are listed with the last dismissed first", () => {
    dismissRole(database, "Technical writer", NOW);
    dismissRole(database, "Solutions engineer", LATER);

    expect(listDismissedRoles(database).map((row) => row.name)).toEqual([
      "Solutions engineer",
      "Technical writer",
    ]);
  });

  test("one there already, in any letter case, is left as it is", () => {
    dismissRole(database, "Technical writer", NOW);

    dismissRole(database, "technical WRITER", LATER);

    expect(listDismissedRoles(database)).toMatchObject([
      { name: "Technical writer", dismissed_at: NOW.toISOString() },
    ]);
  });

  test("Remove takes only that one off", () => {
    dismissRole(database, "Technical writer", NOW);
    dismissRole(database, "Solutions engineer", LATER);
    const writer = listDismissedRoles(database)[1];

    removeDismissedRole(database, writer?.id ?? 0);

    expect(listDismissedRoles(database).map((row) => row.name)).toEqual([
      "Solutions engineer",
    ]);
  });
});
