import { readFileSync } from "node:fs";
import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import type { Database } from "@job-finder/database/database-connection";
import {
  RESUME_FAILURE_REASONS,
  startResume,
} from "@job-finder/database/resume-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createBuildResume } from "../build-resume-handler.ts";
import { FIXTURE_BANK } from "./bank-state.ts";
import { claudeAnswer, claudeStub, NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  drainTasks,
  drainThroughRetries,
  spendAllowance,
  TYPED_TEXT,
} from "./replaced-state.ts";
import { resumeOf, saveWithBank, statusOf } from "./resume-job-state.ts";

// With lines the fake read quotes for a technology and for two people skills.
const DESCRIPTION = [
  TYPED_TEXT,
  "Strong TypeScript.",
  "You will mentor newer engineers.",
  "Clear writing.",
].join("\n");
const AGENT_PORTAL = "Led a team of four to replace the agent portal.";
const BULLET_COUNT = 6;

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
});

afterEach(() => {
  database.close();
});

const save = () => saveWithBank(database, DESCRIPTION);

function rowsOf(sql: string) {
  return database
    .prepare(sql)
    .all()
    .map((row) => ({ ...row }));
}

const gradeRows = () =>
  rowsOf(
    `SELECT ask.name, bank_bullet.text, bullet_grade.match, bullet_grade.reason
       FROM bullet_grade
       JOIN ask ON ask.id = bullet_grade.ask_id
       JOIN bank_bullet ON bank_bullet.id = bullet_grade.bank_bullet_id`,
  );

const gradedAskNames = () =>
  rowsOf(
    `SELECT DISTINCT ask.name FROM ask
       JOIN deep_read ON deep_read.id = ask.deep_read_id
      WHERE deep_read.kind = 'save' AND ask.kind <> 'technology'
        AND ask.label <> 'mentioned'
      ORDER BY ask.position`,
  ).map(({ name }) => String(name));

// The save read alone, so that the build can be met with things changed.
async function readForBuild(job: { posting_id: number }): Promise<void> {
  await models.handlers.read_saved_posting(database, NOW, {
    postingId: job.posting_id,
  });
  database.exec("DELETE FROM task WHERE kind = 'read_saved_posting'");
}

async function startAgain(savedJobId: number, isBudgetIgnored = false) {
  startResume(database, { savedJobId, now: NOW, isBudgetIgnored });
  await drainThroughRetries(database, models.handlers);
}

// The fixture bank as a newer copy, changed by the function given.
function storeNewerBank(change: (file: string) => string): void {
  addBankVersionIfNewer(database, {
    fileVersion: "9.0.0",
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: change(readFileSync(FIXTURE_BANK, "utf8")),
  });
}

describe("the grades of a build", () => {
  test("holds one row for each pair sent, none where the answer left it out", async () => {
    save();

    await drainTasks(database, models.handlers);

    const names = gradedAskNames();
    expect(names).toEqual(
      expect.arrayContaining(["mentoring", "communication", "testing"]),
    );
    const rows = gradeRows();
    expect(rows).toHaveLength(names.length * BULLET_COUNT);
    expect(
      new Set(rows.map((row) => `${String(row.name)}|${String(row.text)}`))
        .size,
    ).toBe(rows.length);
    expect(rows).toContainEqual({
      name: "mentoring",
      text: AGENT_PORTAL,
      match: "full",
      reason: 'The line holds "Led a team".',
    });
    expect(
      rows
        .filter((row) => row.name === "mentoring" && row.match === "none")
        .map((row) => row.reason),
    ).toEqual(Array.from({ length: BULLET_COUNT - 1 }, () => null));
  });

  test("count ahead of Skills, and a bullet that only touches does not", async () => {
    save();

    await drainTasks(database, models.handlers);

    const coverage = rowsOf(
      `SELECT ask.name, resume_ask.coverage FROM resume_ask
         JOIN ask ON ask.id = resume_ask.ask_id`,
    );
    expect(coverage).toEqual(
      expect.arrayContaining([
        { name: "mentoring", coverage: "proven" },
        { name: "communication", coverage: "soft" },
        { name: "testing", coverage: "skills_only" },
      ]),
    );
  });

  test("are asked for in one call that names the job's posting", async () => {
    const job = save();

    await drainTasks(database, models.handlers);

    expect(models.gradingRequests).toHaveLength(1);
    expect(models.gradingRequests[0]).toContain(
      "mentoring\n   - You will mentor newer engineers.",
    );
    expect(models.gradingRequests[0]).not.toContain("TypeScript\n   -");
    expect(
      rowsOf(
        "SELECT posting_id FROM model_call WHERE feature = 'bullet_grading'",
      ),
    ).toEqual([{ posting_id: job.posting_id }]);
  });

  test("are used again by a second build on the same bank copy, with no call", async () => {
    const job = save();
    await drainTasks(database, models.handlers);
    const first = gradeRows();

    await startAgain(job.id);

    expect(rowsOf("SELECT state FROM resume")).toEqual([
      { state: "built" },
      { state: "built" },
    ]);
    expect(models.gradingRequests).toHaveLength(1);
    expect(gradeRows()).toEqual(first);
  });

  test("are asked for again for a changed bullet alone", async () => {
    const job = save();
    await drainTasks(database, models.handlers);
    const first = gradeRows();
    storeNewerBank((file) =>
      file.replace(AGENT_PORTAL, "Led a team of five to replace the portal."),
    );

    await startAgain(job.id);

    expect(models.gradingRequests).toHaveLength(2);
    expect(models.gradingRequests[1].split("\nBULLETS\n")[1]).toBe(
      "1. Led a team of five to replace the portal.",
    );
    expect(gradeRows()).toHaveLength(first.length + gradedAskNames().length);
    expect(gradeRows()).toEqual(expect.arrayContaining(first));
  });

  test("are kept when the build's save fails, so that the next try makes no call", async () => {
    const job = save();
    database.exec(
      `CREATE TRIGGER refuse_save BEFORE INSERT ON resume_ask
       BEGIN SELECT RAISE(ABORT, 'the disk is full'); END`,
    );
    await drainTasks(database, models.handlers);
    expect(resumeOf(database, job.id)?.state).toBe("building");
    expect(gradeRows().length).toBeGreaterThan(0);
    database.exec("DROP TRIGGER refuse_save");
    // The try that makes no call is not stopped by a spent budget either.
    spendAllowance(database);

    await drainTasks(database, models.handlers, hoursAfter(NOW, 1));

    expect(resumeOf(database, job.id)?.state).toBe("built");
    expect(models.gradingRequests).toHaveLength(1);
  });
});

describe("a build with nothing to grade", () => {
  test.each([
    [
      "asks for technologies only",
      "DELETE FROM ask WHERE kind <> 'technology'",
    ],
    [
      "only mentions its duty and people asks",
      "UPDATE ask SET label = 'mentioned' WHERE kind <> 'technology'",
    ],
  ])(
    "makes no call for a posting that %s, and is not over budget",
    async (_case, change) => {
      const job = save();
      await readForBuild(job);
      database.exec(change);
      spendAllowance(database);

      await drainTasks(database, models.handlers);

      expect(resumeOf(database, job.id)?.state).toBe("built");
      expect(models.gradingRequests).toEqual([]);
      expect(gradeRows()).toEqual([]);
    },
  );

  test("makes no call for a bank copy with no bullet that can go on a resume", async () => {
    const job = save();
    await readForBuild(job);
    database.exec("DELETE FROM resume; DELETE FROM task");
    storeNewerBank((file) =>
      JSON.stringify({ ...JSON.parse(file), work: [], projects: [] }),
    );
    spendAllowance(database);

    await startAgain(job.id);

    expect(resumeOf(database, job.id)).toMatchObject({
      state: "failed",
      last_error: RESUME_FAILURE_REASONS.noBullets,
    });
    expect(models.gradingRequests).toEqual([]);
  });
});

describe("a build whose grading does not work", () => {
  function expectEnd(savedJobId: number, state: string, lastError: unknown) {
    expect(resumeOf(database, savedJobId)).toMatchObject({
      state,
      last_error: lastError,
    });
    expect(statusOf(database, savedJobId)).toBe("saved");
    expect(gradeRows()).toEqual([]);
  }

  test("is over budget when it is used up, with no call", async () => {
    const job = save();
    await readForBuild(job);
    spendAllowance(database);

    await drainThroughRetries(database, models.handlers);

    expectEnd(job.id, "over_budget", null);
    expect(models.gradingRequests).toEqual([]);
  });

  test("goes through past a used up budget when it ignores it", async () => {
    const job = save();
    await readForBuild(job);
    database.exec("DELETE FROM resume; DELETE FROM task");
    spendAllowance(database);

    await startAgain(job.id, true);

    expect(resumeOf(database, job.id)?.state).toBe("built");
    expect(models.gradingRequests).toHaveLength(1);
  });

  test("fails after the last try when no answer could be used, each try making its call", async () => {
    const job = save();
    const unusable = claudeAnswer({ pairs: [] });
    const claude = claudeStub(unusable, unusable, unusable);
    const handlers = {
      ...models.handlers,
      build_resume: createBuildResume({
        ...models.dependencies,
        createClaudeClient: claude.createClaudeClient,
      }),
    };
    await readForBuild(job);

    await drainTasks(database, handlers);
    expect(resumeOf(database, job.id)?.state).toBe("building");
    await drainThroughRetries(database, handlers);

    expectEnd(job.id, "failed", RESUME_FAILURE_REASONS.unusableAnswer);
    expect(claude.create).toHaveBeenCalledTimes(3);
  });

  test("fails after the last try when the call failed", async () => {
    const job = save();
    models.failing = new Set(["bullet_grading"]);

    await drainThroughRetries(database, models.handlers);

    expectEnd(job.id, "failed", RESUME_FAILURE_REASONS.noAnswer);
    expect(models.gradingRequests).toHaveLength(3);
    expect(
      rowsOf("SELECT last_error FROM task WHERE kind = 'build_resume'"),
    ).toEqual([
      {
        last_error: `${RESUME_FAILURE_REASONS.noAnswer} The service is down.`,
      },
    ]);
  });
});
