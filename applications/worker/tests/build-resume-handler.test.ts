import { fakePostingRead } from "@job-finder/anthropic-client/fake-claude-client";
import type { Database } from "@job-finder/database/database-connection";
import { saveOwnerPhone } from "@job-finder/database/owner-contact-queries";
import {
  findShownResume,
  RESUME_FAILURE_REASONS,
  startResume,
} from "@job-finder/database/resume-queries";
import { changeSavedJobStatus } from "@job-finder/database/saved-job-queries";
import {
  insertTechnologyPair,
  insertTermSwap,
} from "@job-finder/database/technology-rule-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { buildFingerprintOf } from "@job-finder/resume-building/build-fingerprint";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createReadSavedPosting,
  failReadSavedPosting,
} from "../read-saved-posting-handler.ts";
import { storeChangedBank } from "./bank-state.ts";
import { claudeAnswer, claudeStub, NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  resumeOf as newestResumeOf,
  saveWithBank,
  statusOf as jobStatusOf,
} from "./resume-job-state.ts";
import {
  drainTasks,
  drainThroughRetries,
  spendAllowance,
  TYPED_TEXT,
} from "./replaced-state.ts";

const ANSWER = fakePostingRead(`Company: Harbor\n\n${TYPED_TEXT}`, "save");
const SHORT_TEXT = "Build the editor.";

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
});

afterEach(() => {
  database.close();
});

const save = (description: string = TYPED_TEXT) =>
  saveWithBank(database, description);
const resumeOf = (savedJobId: number) => newestResumeOf(database, savedJobId);
const statusOf = (savedJobId: number) => jobStatusOf(database, savedJobId);

function coverageByName() {
  const rows = database
    .prepare(
      `SELECT ask.name, resume_ask.coverage FROM resume_ask
         JOIN ask ON ask.id = resume_ask.ask_id`,
    )
    .all();
  return Object.fromEntries(
    rows.map((row) => [String(row.name), String(row.coverage)]),
  );
}

function payloadsOf(kind: string) {
  return database
    .prepare("SELECT payload FROM task WHERE kind = ?")
    .all(kind)
    .map((row) => JSON.parse(String(row.payload)) as unknown);
}

function dismiss(job: { id: number; posting_id: number }): void {
  const at = NOW.toISOString();
  changeSavedJobStatus(database, {
    savedJobId: job.id,
    postingId: job.posting_id,
    status: "dismissed",
    at,
    recordedAt: at,
  });
}

function loseText(postingId: number): void {
  database
    .prepare("UPDATE listing SET description = NULL WHERE posting_id = ?")
    .run(postingId);
}

const readTask = () => models.handlers.read_saved_posting;

describe("a build that works", () => {
  test("is built from the save read, and moves the job to Reviewing", async () => {
    const job = save();

    await drainTasks(database, models.handlers);

    const shown = findShownResume(database, job.id);
    expect(
      shown?.built?.content.jobs.map((entry) => [entry.heading, entry.company]),
    ).toEqual([
      ["Senior UI Engineer", "Lumen Audio"],
      ["Front-end Developer", "Keystone Realty"],
    ]);
    // The fixture's bank proves few of the fake read's Required asks.
    expect(shown?.built?.grade).toBe("D");
    expect(shown?.built?.bullets.length).toBeGreaterThan(0);
    expect(shown?.built?.asks.length).toBeGreaterThan(0);
    expect(statusOf(job.id)).toBe("reviewing");
    expect(models.claudeFeatures).toEqual([
      "deep_read_on_save",
      "bullet_grading",
    ]);
  });

  test("keeps its grade, and what the card reads, when the bank is pulled again", async () => {
    const job = save();
    await drainTasks(database, models.handlers);
    const before = findShownResume(database, job.id)?.built;

    storeChangedBank(database, { work: [], projects: [] });

    expect(before).toMatchObject({ grade: "D", bankVersion: "1.0.0" });
    expect(findShownResume(database, job.id)?.built).toEqual(before);
  });

  // The bank's list holds TypeScript and testing. The line with TypeScript
  // does not name it, and no line is picked for testing.
  test("counts an ask only Skills answers as skills_only, and one a line comes close to as soft", async () => {
    const job = save([TYPED_TEXT, "Strong TypeScript."].join("\n"));

    await drainTasks(database, models.handlers);

    expect(coverageByName()).toMatchObject({
      TypeScript: "soft",
      testing: "skills_only",
      "frontend development": "none",
    });
    const built = findShownResume(database, job.id)?.built;
    expect(built?.content.skillGroups).toEqual([
      {
        name: "Languages, frameworks and tools",
        skills: ["TypeScript", "React"],
      },
      {
        name: "Technical skills",
        skills: ["Testing", "Performance", "Mentoring"],
      },
    ]);
  });

  test("keeps each ask's coverage and the grade whatever Skills adds from the page", async () => {
    const job = save([TYPED_TEXT, "Strong TypeScript."].join("\n"));
    await drainTasks(database, models.handlers);
    const withAdded = findShownResume(database, job.id)?.built;

    // The same bank but for its list, which holds only the names asked for.
    const skills = [
      { name: "Languages, frameworks and tools", keywords: ["TypeScript"] },
      { name: "Technical skills", keywords: ["Testing", "Performance"] },
    ];
    storeChangedBank(database, { skills });
    startResume(database, {
      savedJobId: job.id,
      now: NOW,
      isBudgetIgnored: false,
    });
    await drainTasks(database, models.handlers);

    const without = findShownResume(database, job.id)?.built;
    const gradedOf = (built: typeof without) => ({
      grade: built?.grade,
      coverages: built?.asks.map(({ ask_id, coverage }) => [ask_id, coverage]),
    });
    expect(without?.content.skillGroups).not.toEqual(
      withAdded?.content.skillGroups,
    );
    expect(gradedOf(without)).toEqual(gradedOf(withAdded));
  });

  test("keeps the fingerprint of the pairs and swaps its build read", async () => {
    const at = NOW.toISOString();
    insertTechnologyPair(
      database,
      {
        technology: "React",
        countsFor: "Vue",
        strength: "close",
        isBothWays: false,
      },
      at,
    );
    insertTermSwap(database, { term: "K8s", equalTerm: "Kubernetes" }, at);
    const builtWith = buildFingerprintOf(readTechnologyRules(database));
    const job = save();

    await drainTasks(database, models.handlers);
    insertTermSwap(database, { term: "TS", equalTerm: "TypeScript" }, at);

    const builtFrom = findShownResume(database, job.id)?.built?.built_from;
    expect(builtFrom).toBe(builtWith);
    expect(builtFrom).not.toBe(
      buildFingerprintOf(readTechnologyRules(database)),
    );
  });

  test("gives no model, task or stored words the owner's phone number", async () => {
    const phone = "(555) 010-0142";
    saveOwnerPhone(database, phone, NOW);
    const job = save();

    await drainTasks(database, models.handlers);

    const sent = models.requests.join("\n");
    expect(sent).toContain("Build the design system");
    expect(sent).not.toContain(phone);
    const stored = database
      .prepare("SELECT content FROM resume WHERE saved_job_id = ?")
      .get(job.id);
    expect(stored?.content).toContain("Sample Person");
    expect(stored?.content).not.toContain(phone);
    expect(JSON.stringify(payloadsOf("build_resume"))).not.toContain(phone);
  });

  test("is left as it is when the task runs again", async () => {
    const job = save();
    await drainTasks(database, models.handlers);
    const before = findShownResume(database, job.id);

    await models.handlers.build_resume(database, NOW, {
      resumeId: before?.newest.id,
    });

    expect(findShownResume(database, job.id)).toEqual(before);
  });

  test("takes the save read's ignored budget into the build", async () => {
    const job = save();
    const resumeId = resumeOf(job.id)?.id;

    await readTask()(database, NOW, {
      postingId: job.posting_id,
      ignoreBudget: true,
    });

    expect(payloadsOf("build_resume")).toEqual([
      { resumeId, ignoreBudget: true },
    ]);
  });

  test("goes on when the save read's last try lost only its check", async () => {
    const job = save();
    models.failing = new Set(["knockout_check"]);

    await drainThroughRetries(database, models.handlers);

    expect(resumeOf(job.id)?.state).toBe("built");
    expect(payloadsOf("build_resume")).toHaveLength(1);
  });
});

describe("a build that does not work", () => {
  const ended = (lastError: string | null, state = "failed") =>
    expect.objectContaining({ state, last_error: lastError }) as unknown;

  async function expectEnd(savedJobId: number, end: unknown): Promise<void> {
    await drainThroughRetries(database, models.handlers);
    expect(resumeOf(savedJobId)).toEqual(end);
    expect(statusOf(savedJobId)).toBe("saved");
  }

  test("is over budget when the save read is", async () => {
    const job = save();
    spendAllowance(database);

    await expectEnd(job.id, ended(null, "over_budget"));
  });

  test("fails on a posting too short to read", async () => {
    const job = save(SHORT_TEXT);

    await expectEnd(job.id, ended(RESUME_FAILURE_REASONS.tooShort));
  });

  test("fails on an answer that could not be used", async () => {
    const job = save();
    const claude = claudeStub(claudeAnswer({ ...ANSWER, asks: [] }));
    const handlers = {
      ...models.handlers,
      read_saved_posting: createReadSavedPosting({
        ...models.dependencies,
        createClaudeClient: claude.createClaudeClient,
      }),
    };

    await drainTasks(database, handlers);

    expect(resumeOf(job.id)).toEqual(
      ended(RESUME_FAILURE_REASONS.unusableAnswer),
    );
    expect(statusOf(job.id)).toBe("saved");
  });

  test("fails when the model did not answer the last try", async () => {
    const job = save();
    models.failing = new Set(["deep_read_on_save"]);

    await expectEnd(job.id, ended(RESUME_FAILURE_REASONS.noAnswer));
  });

  test.each([
    [
      "was dismissed",
      (job: ReturnType<typeof save>) => {
        dismiss(job);
      },
    ],
    [
      "has no text by then",
      (job: ReturnType<typeof save>) => {
        loseText(job.posting_id);
      },
    ],
  ])("fails when the job %s before the read", async (_case, change) => {
    const job = save();
    change(job);

    await drainTasks(database, models.handlers);

    expect(resumeOf(job.id)).toEqual(
      ended(RESUME_FAILURE_REASONS.nothingToBuildFrom),
    );
    expect(statusOf(job.id)).not.toBe("reviewing");
    expect(models.claudeFeatures).toEqual([]);
  });

  test("fails the same way when the read's last try finds no job", () => {
    const job = save();
    dismiss(job);

    failReadSavedPosting(
      database,
      NOW,
      { postingId: job.posting_id },
      "The service is down.",
    );

    expect(resumeOf(job.id)).toEqual(
      ended(RESUME_FAILURE_REASONS.nothingToBuildFrom),
    );
  });

  test.each([
    ["was dismissed", true],
    ["has no text by then", false],
  ])("fails when the job %s after the read", async (_case, isDismissed) => {
    const job = save();
    await readTask()(database, NOW, { postingId: job.posting_id });
    // Only the build is left to find the job changed.
    database.exec("DELETE FROM task WHERE kind = 'read_saved_posting'");
    if (isDismissed) {
      dismiss(job);
    } else {
      loseText(job.posting_id);
    }

    await drainTasks(database, models.handlers);

    expect(resumeOf(job.id)).toEqual(
      ended(RESUME_FAILURE_REASONS.nothingToBuildFrom),
    );
  });

  test("fails on a bank copy with no bullet to show", async () => {
    const job = save();
    database.exec("DELETE FROM resume; DELETE FROM task");
    storeChangedBank(database, { work: [], projects: [] });
    startResume(database, {
      savedJobId: job.id,
      now: NOW,
      isBudgetIgnored: false,
    });

    await expectEnd(job.id, ended(RESUME_FAILURE_REASONS.noBullets));
  });

  test("fails when the build's last try fails for another reason", async () => {
    const job = save();
    database.exec("UPDATE bank_version SET body = '{}'");

    await expectEnd(job.id, ended(RESUME_FAILURE_REASONS.buildFailed));
  });
});

// What Rebuild and "Build anyway" start, after each way the save read can end.
describe("a build started again", () => {
  async function startAgain(savedJobId: number, isBudgetIgnored = false) {
    startResume(database, { savedJobId, now: NOW, isBudgetIgnored });
    await drainThroughRetries(database, models.handlers);
  }

  function rowsOf(table: "resume" | "deep_read") {
    return database.prepare(`SELECT state FROM ${table} ORDER BY id`).all();
  }

  function expectBuilt(savedJobId: number, earlier: string): void {
    expect(rowsOf("resume")).toEqual([{ state: earlier }, { state: "built" }]);
    expect(rowsOf("deep_read").at(-1)).toEqual({ state: "done" });
    expect(statusOf(savedJobId)).toBe("reviewing");
  }

  function setText(postingId: number, description: string): void {
    database
      .prepare("UPDATE listing SET description = ? WHERE posting_id = ?")
      .run(description, postingId);
  }

  test("reads again and is built after a read that failed", async () => {
    const job = save();
    models.failing = new Set(["deep_read_on_save"]);
    await drainThroughRetries(database, models.handlers);
    models.failing = new Set();
    models.claudeFeatures.length = 0;

    await startAgain(job.id);

    expectBuilt(job.id, "failed");
    expect(models.claudeFeatures).toEqual([
      "deep_read_on_save",
      "bullet_grading",
    ]);
  });

  test("reads again past a spent budget and is built, asked to ignore it", async () => {
    const job = save();
    spendAllowance(database);
    await drainThroughRetries(database, models.handlers);

    await startAgain(job.id, true);

    expectBuilt(job.id, "over_budget");
  });

  test("is over budget again when the budget is kept", async () => {
    const job = save();
    spendAllowance(database);
    await drainThroughRetries(database, models.handlers);

    await startAgain(job.id);

    expect(rowsOf("resume")).toEqual([
      { state: "over_budget" },
      { state: "over_budget" },
    ]);
  });

  test("is built once the posting that was too short has its text", async () => {
    const job = save(SHORT_TEXT);
    await drainThroughRetries(database, models.handlers);
    setText(job.posting_id, TYPED_TEXT);

    await startAgain(job.id);

    expectBuilt(job.id, "failed");
  });

  test("fails with the same reason while the posting is still too short", async () => {
    const job = save(SHORT_TEXT);
    await drainThroughRetries(database, models.handlers);

    await startAgain(job.id);

    const tooShort = {
      state: "failed",
      last_error: RESUME_FAILURE_REASONS.tooShort,
    };
    expect(
      database.prepare("SELECT state, last_error FROM resume").all(),
    ).toEqual([tooShort, tooShort]);
    expect(statusOf(job.id)).toBe("saved");
    expect(models.claudeFeatures).toEqual([]);
  });
});
