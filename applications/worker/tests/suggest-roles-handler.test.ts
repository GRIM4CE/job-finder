import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import type { Database } from "@job-finder/database/database-connection";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  dismissRole,
  insertSuggestedRoles,
  listSuggestedRoles,
  queueRoleSuggestionTask,
  retryRoleSuggestionTask,
  SUGGEST_ROLES_TASK_KIND,
} from "@job-finder/database/suggested-role-queries";
import { queueOneTask } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createSuggestRoles } from "../suggest-roles-handler.ts";
import { runTick } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import {
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
} from "./listing-state.ts";
import { spendAllowance } from "./replaced-state.ts";

const PICKS = {
  rolesWanted: ["Frontend"],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};
const DOWN = new Error("The service is down.");
const NO_ROLE_LEFT = claudeAnswer({
  roles: [{ name: "Frontend", why: "You built it." }],
});

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function savePicks(): void {
  insertProfileVersion(database, {
    body: "Ten years of web products.",
    minimumSalaryCents: undefined,
    picks: PICKS,
    createdAt: NOW.toISOString(),
  });
}

// As the pull and the save leave things: the task is queued.
function bankAndPicks(): void {
  storeBank(database);
  savePicks();
}

// The fake model, counted.
function fakeModel() {
  const create = vi.fn<(feature: string) => void>();
  const createClaudeClient: typeof createFakeClaudeClient = (context) => {
    const fake = createFakeClaudeClient(context);
    return {
      context,
      messages: {
        create(params, options) {
          create(options.feature);
          return fake.messages.create(params, options);
        },
      },
    };
  };
  return { create, createClaudeClient };
}

type Model = Pick<ReturnType<typeof fakeModel>, "createClaudeClient">;

function tickAt(moment: Date, { createClaudeClient }: Model) {
  return runTick(database, moment, {
    [SUGGEST_ROLES_TASK_KIND]: createSuggestRoles({
      createClaudeClient,
      dailyCapDollars: DAILY_CAP_DOLLARS,
    }),
  });
}

function suggestionTasks() {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id")
    .all(SUGGEST_ROLES_TASK_KIND);
}

function roleRows(): unknown[] {
  return database.prepare("SELECT * FROM suggested_role").all();
}

function queueAgain(): void {
  queueOneTask(database, SUGGEST_ROLES_TASK_KIND, NOW, {
    isBudgetIgnored: false,
  });
}

describe("the suggest_roles task", () => {
  test("makes one call for a new bank copy and stores its roles", async () => {
    bankAndPicks();
    dismissRole(database, "growth engineer", NOW);
    const model = fakeModel();

    expect(await tickAt(NOW, model)).toBe("done");

    expect(model.create.mock.calls).toEqual([["role_suggestion"]]);
    expect(listSuggestedRoles(database, 1).map((row) => row.name)).toEqual([
      "Product engineer",
      "Developer experience engineer",
      "Full stack engineer",
      "Accessibility engineer",
      "AI engineer",
    ]);
    expect(
      database.prepare("SELECT feature, posting_id FROM model_call").all(),
    ).toMatchObject([{ feature: "role_suggestion", posting_id: null }]);
    expect(suggestionTasks()).toMatchObject([{ status: "done" }]);
  });

  test("run twice makes one call", async () => {
    bankAndPicks();
    const model = fakeModel();
    await tickAt(NOW, model);
    const rows = roleRows();

    queueAgain();
    expect(await tickAt(NOW, model)).toBe("done");

    expect(model.create).toHaveBeenCalledOnce();
    expect(roleRows()).toEqual(rows);
  });

  test.each([
    ["no bank copy", savePicks],
    ["no picks", () => storeBank(database)],
    [
      "rows there already",
      () => {
        bankAndPicks();
        insertSuggestedRoles(database, {
          bankVersionId: 1,
          roles: [{ name: "Writer", why: "You wrote." }],
          createdAt: NOW.toISOString(),
        });
      },
    ],
  ])("ends done with no call with %s", async (_what, arrange) => {
    arrange();
    queueAgain();
    const before = roleRows();
    const model = fakeModel();

    expect(await tickAt(NOW, model)).toBe("done");

    expect(model.create).not.toHaveBeenCalled();
    expect(roleRows()).toEqual(before);
  });

  test("asks again for a newer copy", async () => {
    bankAndPicks();
    const model = fakeModel();
    await tickAt(NOW, model);

    storeBank(database, undefined, "2.0.0");
    queueRoleSuggestionTask(database, NOW);
    await tickAt(NOW, model);

    expect(model.create).toHaveBeenCalledTimes(2);
    expect(listSuggestedRoles(database, 2).length).toBeGreaterThan(0);
  });

  test.each([
    ["the call fails", DOWN, "The service is down."],
    [
      "the answer leaves no role",
      NO_ROLE_LEFT,
      "Claude's answer leaves no role to suggest.",
    ],
  ])(
    "when %s on every try ends failed after three and stores no row",
    async (_what, reply, error) => {
      bankAndPicks();
      const stub = claudeStub(reply, reply, reply);

      for (let hour = 0; hour < 4; hour += 1) {
        await tickAt(hoursAfter(NOW, hour), stub);
      }

      expect(stub.create).toHaveBeenCalledTimes(3);
      expect(roleRows()).toEqual([]);
      expect(suggestionTasks()).toMatchObject([
        { status: "failed", last_error: error },
      ]);
    },
  );

  test("over the budget ends done with no call, and a Retry calls past it", async () => {
    bankAndPicks();
    spendAllowance(database);
    const model = fakeModel();

    expect(await tickAt(NOW, model)).toBe("done");
    expect(model.create).not.toHaveBeenCalled();
    expect(roleRows()).toEqual([]);
    expect(suggestionTasks()).toMatchObject([{ status: "done" }]);

    retryRoleSuggestionTask(database, NOW);
    await tickAt(NOW, model);

    expect(model.create).toHaveBeenCalledOnce();
    expect(roleRows().length).toBeGreaterThan(0);
  });
});
