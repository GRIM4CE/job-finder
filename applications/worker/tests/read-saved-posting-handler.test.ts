import { spawnSync } from "node:child_process";
import { fakePostingRead } from "@job-finder/anthropic-client/fake-claude-client";
import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import { findPostingRead } from "@job-finder/database/deep-read-queries";
import { saveWaitingLink } from "@job-finder/database/owner-listing-queries";
import { savePosting } from "@job-finder/database/save-posting";
import {
  changeSavedJobStatus,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { queueTask } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createReadSavedPosting,
  failReadSavedPosting,
} from "../read-saved-posting-handler.ts";
import { runTick } from "../tick.ts";
import {
  claudeAnswer,
  claudeStub,
  LINKEDIN_ADDRESS,
  NOW,
} from "./listing-state.ts";
import { FAILURE_STEPS, recordingModels } from "./recording-models.ts";
import {
  addJustRead,
  addNeverRead,
  addPassed,
  addProfileAndBank,
  drainTasks,
  drainThroughRetries,
  scoresOf,
  spendAllowance,
  TYPED_TEXT,
} from "./replaced-state.ts";
import {
  createWorkerFolder,
  removeWorkerFolder,
  WORKER,
  workerEnvironment,
} from "./worker-process.ts";

const SHORT_TEXT = "Build the editor.";
const KIND = "read_saved_posting";
const TEST_TIMEOUT_MILLISECONDS = 40_000;
// Its last line is one the first read quotes nothing from.
const DESCRIPTION = `${TYPED_TEXT}\nWe talk through hard problems together.`;
const ANSWER = fakePostingRead(`Company: Harbor\n\n${DESCRIPTION}`, "save");

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
});

afterEach(() => {
  database.close();
});

function save(postingId: number): void {
  if (savePosting(database, postingId, NOW) === undefined) {
    throw new Error("the posting was not saved");
  }
}

// Passed by the filter, with its first read and check done and no task left.
async function addFirstRead(): Promise<number> {
  addProfileAndBank(database);
  const postingId = addPassed(database, { description: DESCRIPTION });
  await models.handlers.deep_read_posting(database, NOW, { postingId });
  database.exec("DELETE FROM task");
  models.claudeFeatures.length = 0;
  return postingId;
}

function run(postingId: number): Promise<void> {
  return models.handlers[KIND](database, NOW, { postingId });
}

// The mail check each tick schedules is cleared first, so it never takes the
// tick from the read task.
function tick(handler = models.handlers[KIND], hoursLater = 0) {
  database.exec("DELETE FROM task WHERE kind = 'poll_mail'");
  return runTick(
    database,
    hoursAfter(NOW, hoursLater),
    { [KIND]: handler },
    FAILURE_STEPS,
  );
}

function handlerWith(claude: ReturnType<typeof claudeStub>) {
  return createReadSavedPosting({
    ...models.dependencies,
    createClaudeClient: claude.createClaudeClient,
  });
}

function rowsOf(sql: string): Record<string, unknown>[] {
  return database
    .prepare(sql)
    .all()
    .map((row) => ({ ...row }));
}

function reads() {
  return rowsOf("SELECT kind, state, last_error FROM deep_read ORDER BY id");
}

function checkKinds() {
  return rowsOf("SELECT kind FROM knockout_check ORDER BY id").map(
    (row) => row.kind,
  );
}

function comparisons() {
  return rowsOf(
    `SELECT deep_read_id, earlier_read_id, must_have_count,
            missed_must_haves, missed_knockouts
       FROM read_comparison`,
  );
}

function everythingSaved() {
  return [
    "deep_read",
    "ask",
    "knockout_check",
    "read_comparison",
    "model_call",
  ].flatMap((table) => rowsOf(`SELECT * FROM ${table}`));
}

function readInUse(postingId: number) {
  const read = findPostingRead(database, postingId)?.latest;
  return read === undefined ? undefined : [read.kind, read.state];
}

const FIRST_READ = { kind: "arrival", state: "done", last_error: null };
const SAVE_READ = { kind: "save", state: "done", last_error: null };

describe("the read_saved_posting task", () => {
  test("saves the read, its comparison and its check, and queues no score", async () => {
    const postingId = await addFirstRead();
    save(postingId);

    await drainTasks(database, models.handlers);

    expect(models.claudeFeatures).toEqual([
      "deep_read_on_save",
      "bullet_grading",
    ]);
    expect(reads()).toEqual([FIRST_READ, SAVE_READ]);
    expect(comparisons()).toEqual([
      {
        deep_read_id: 2,
        earlier_read_id: 1,
        must_have_count: 4,
        // The one ask the first read did not have, on a line of its own.
        missed_must_haves: 1,
        missed_knockouts: 0,
      },
    ]);
    expect(checkKinds()).toEqual(["arrival", "save"]);
    expect(readInUse(postingId)).toEqual(["save", "done"]);
    expect(
      rowsOf("SELECT kind, status FROM task WHERE kind <> 'poll_mail'"),
    ).toEqual([
      { kind: KIND, status: "done" },
      // No handler here takes the sorting under the profile's filters.
      { kind: "sort_by_profile_filters", status: "queued" },
      { kind: "build_resume", status: "done" },
      { kind: "review_resume", status: "queued" },
    ]);
    expect(scoresOf(database)).toEqual([]);
  });

  test("saves no comparison when no first read is done", async () => {
    addProfileAndBank(database);
    const postingId = addPassed(database, { description: DESCRIPTION });
    save(postingId);

    await drainTasks(database, models.handlers);

    expect(reads()).toEqual([SAVE_READ]);
    expect(checkKinds()).toEqual(["save"]);
    expect(comparisons()).toEqual([]);
    expect(rowsOf("SELECT 1 FROM task WHERE kind = 'score_posting'")).toEqual(
      [],
    );
  });

  test("makes no call when it is run again", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    await run(postingId);
    const saved = everythingSaved();
    models.claudeFeatures.length = 0;

    await run(postingId);

    expect(models.claudeFeatures).toEqual([]);
    expect(everythingSaved()).toEqual(saved);
  });

  test("makes only Jev's call on the next try when that call failed after the read was saved", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    models.failing = new Set(["knockout_check"]);

    expect(await tick()).toBe("failed");
    expect(reads()).toEqual([FIRST_READ, SAVE_READ]);
    expect(checkKinds()).toEqual(["arrival"]);
    expect(comparisons()).toHaveLength(1);

    models.failing = new Set();
    models.claudeFeatures.length = 0;
    const callsBefore = rowsOf("SELECT id FROM model_call").length;

    expect(await tick(models.handlers[KIND], 1)).toBe("done");

    expect(models.claudeFeatures).toEqual([]);
    expect(
      rowsOf("SELECT feature FROM model_call ORDER BY id").slice(callsBefore),
    ).toEqual([{ feature: "knockout_check" }]);
    expect(checkKinds()).toEqual(["arrival", "save"]);
    expect(reads()).toEqual([FIRST_READ, SAVE_READ]);
    expect(comparisons()).toHaveLength(1);
  });
});

describe("how the read_saved_posting task ends", () => {
  test("with a too_short read and no call for a description under 700 characters", async () => {
    const postingId = addPassed(database, {
      description: `  ${SHORT_TEXT.padEnd(699, "x")}  `,
    });
    save(postingId);

    expect(await tick()).toBe("done");

    expect(models.claudeFeatures).toEqual([]);
    expect(reads()).toEqual([
      { kind: "save", state: "too_short", last_error: null },
    ]);
    expect(checkKinds()).toEqual([]);
    expect(await tick(models.handlers[KIND], 1)).toBe("idle");
  });

  test("with an over_budget read and no call when the budget is spent", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    spendAllowance(database);

    expect(await tick()).toBe("done");

    expect(models.claudeFeatures).toEqual([]);
    expect(reads()).toEqual([
      FIRST_READ,
      { kind: "save", state: "over_budget", last_error: null },
    ]);
    expect(readInUse(postingId)).toEqual(["arrival", "done"]);
    expect(await tick(models.handlers[KIND], 1)).toBe("idle");
  });

  test("with a failed read and its reason for an answer that cannot be used, not tried again", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    const claude = claudeStub(claudeAnswer({ ...ANSWER, asks: [] }));

    expect(await tick(handlerWith(claude))).toBe("done");

    expect(reads()).toEqual([
      FIRST_READ,
      {
        kind: "save",
        state: "failed",
        last_error: expect.stringContaining("Claude's answer") as string,
      },
    ]);
    expect(readInUse(postingId)).toEqual(["arrival", "done"]);
    expect(await tick(handlerWith(claude), 1)).toBe("idle");
    expect(claude.create).toHaveBeenCalledTimes(1);
  });

  test("with nothing saved and another try for any other error", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    const claude = claudeStub(new Error("The service is down."));

    expect(await tick(handlerWith(claude))).toBe("failed");

    expect(reads()).toEqual([FIRST_READ]);
    expect(rowsOf("SELECT status, attempts FROM task")).toContainEqual({
      status: "queued",
      attempts: 1,
    });
    expect(readInUse(postingId)).toEqual(["arrival", "done"]);
  });

  test("with a failed read and its reason after the last try", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    models.failing = new Set(["deep_read_on_save"]);

    await drainThroughRetries(database, models.handlers);

    expect(reads()).toEqual([
      FIRST_READ,
      { kind: "save", state: "failed", last_error: "The service is down." },
    ]);
    expect(rowsOf(`SELECT status FROM task WHERE kind = '${KIND}'`)).toEqual([
      { status: "failed" },
    ]);
    expect(readInUse(postingId)).toEqual(["arrival", "done"]);
  });

  test("with nothing added when only the check was lost on the last try", async () => {
    const postingId = await addFirstRead();
    save(postingId);
    models.failing = new Set(["knockout_check"]);

    await drainThroughRetries(database, models.handlers);

    expect(reads()).toEqual([FIRST_READ, SAVE_READ]);
    expect(checkKinds()).toEqual(["arrival"]);
    expect(comparisons()).toHaveLength(1);
    expect(rowsOf(`SELECT status FROM task WHERE kind = '${KIND}'`)).toEqual([
      { status: "failed" },
    ]);
    expect(readInUse(postingId)).toEqual(["save", "done"]);
  });
});

describe("a posting saved before its first read ran", () => {
  test("gets both reads, a check of each kind, and a score", async () => {
    addProfileAndBank(database);
    const postingId = addJustRead(database, { description: DESCRIPTION });
    save(postingId);
    expect(rowsOf("SELECT kind FROM task ORDER BY id")).toEqual([
      // Queued by the profile version, so the save adds no second one.
      { kind: "sort_by_profile_filters" },
      { kind: "filter_posting" },
      { kind: KIND },
    ]);

    await drainTasks(database, models.handlers);

    expect(models.claudeFeatures).toEqual([
      "deep_read_on_save",
      "bullet_grading",
      "deep_read",
      "scoring",
    ]);
    expect(reads()).toEqual([SAVE_READ, FIRST_READ]);
    expect(checkKinds()).toEqual(["save", "arrival"]);
    expect(scoresOf(database)).toHaveLength(1);
    expect(comparisons()).toEqual([]);
    expect(readInUse(postingId)).toEqual(["save", "done"]);
  });
});

describe("a posting the read_saved_posting task leaves alone", () => {
  test.each([
    ["is not saved", () => addPassed(database, { description: DESCRIPTION })],
    [
      "is dismissed by then",
      () => {
        const postingId = addPassed(database, { description: DESCRIPTION });
        const saved = insertSavedJob(database, postingId, NOW.toISOString());
        changeSavedJobStatus(database, {
          savedJobId: saved?.id ?? 0,
          postingId,
          status: "dismissed",
          at: NOW.toISOString(),
          recordedAt: NOW.toISOString(),
        });
        return postingId;
      },
    ],
    [
      "has no text",
      () => {
        const postingId = addNeverRead(database);
        save(postingId);
        return postingId;
      },
    ],
  ])("writes nothing and makes no call for one that %s", async (_name, add) => {
    const postingId = add();

    await run(postingId);
    failReadSavedPosting(database, NOW, { postingId }, "Why.");

    expect(models.claudeFeatures).toEqual([]);
    expect(everythingSaved()).toEqual([]);
  });
});

test(
  "the real worker takes a saved job's read after the owner's link and before the filter",
  () => {
    const worker = createWorkerFolder();
    const seeded = openDatabase(worker.databasePath);
    const postingId = addPassed(seeded, { description: DESCRIPTION });
    const linked = addPassed(seeded);
    // One of each kind, with the one to be taken last queued longest.
    queueTask(seeded, "filter_posting", { postingId }, NOW, NOW);
    savePosting(seeded, postingId, hoursAfter(NOW, 1));
    saveWaitingLink(seeded, linked, LINKEDIN_ADDRESS, hoursAfter(NOW, 2));
    seeded.close();
    const taken = () => {
      const after = openDatabase(worker.databasePath);
      const kinds = after
        .prepare("SELECT kind FROM task WHERE status = 'done' ORDER BY kind")
        .all()
        .map((row) => row.kind);
      after.close();
      return kinds;
    };
    const once = () => {
      spawnSync(process.execPath, [WORKER, "once"], {
        env: workerEnvironment(worker),
      });
      return taken();
    };

    expect(once()).toEqual(["poll_mail"]);
    expect(once()).toEqual(["poll_mail", "read_owner_listing"]);
    expect(once()).toEqual(["poll_mail", "read_owner_listing", KIND]);
    expect(once()).toEqual([
      "filter_posting",
      "poll_mail",
      "read_owner_listing",
      KIND,
    ]);
    removeWorkerFolder(worker);
  },
  TEST_TIMEOUT_MILLISECONDS,
);
