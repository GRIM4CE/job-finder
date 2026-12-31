import type { Database } from "@job-finder/database/database-connection";
import { findShownResume } from "@job-finder/database/resume-queries";
import { findResumePdf } from "@job-finder/database/resume-pdf-queries";
import {
  listReviewFindings,
  REVIEW_RESUME_TASK_KIND,
} from "@job-finder/database/review-finding-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createReviewResume,
  failReviewResume,
} from "../review-resume-handler.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import { NOW } from "./listing-state.ts";
import { FAILURE_STEPS, recordingModels } from "./recording-models.ts";
import { resumeOf, saveWithBank } from "./resume-job-state.ts";
import { drainTasks, spendAllowance, TYPED_TEXT } from "./replaced-state.ts";

// Longer than every retry's wait and every lock.
const RETRY_HOURS = 8;
// A word the fixture bank's resume does not say, for the missing keyword.
const DESCRIPTION = `We run Kubernetes.\n\n${TYPED_TEXT}`;
const STEPS = {
  ...FAILURE_STEPS,
  [REVIEW_RESUME_TASK_KIND]: failReviewResume,
};

let database: Database;
let models: ReturnType<typeof recordingModels>;
let handlers: TaskHandlers;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
  handlers = {
    ...models.handlers,
    [REVIEW_RESUME_TASK_KIND]: createReviewResume(models.dependencies),
  };
});

afterEach(() => {
  database.close();
});

// A saved job with its resume built and its review still waiting: a worker with
// no handler for the review leaves its task.
async function build() {
  const job = saveWithBank(database, DESCRIPTION);
  await drainTasks(database, models.handlers);
  models.claudeFeatures.length = 0;
  return { job, resumeId: resumeOf(database, job.id)?.id ?? 0 };
}

const review = (resumeId: number, isBudgetIgnored = false) =>
  handlers[REVIEW_RESUME_TASK_KIND](database, NOW, {
    resumeId,
    ...(isBudgetIgnored ? { ignoreBudget: true } : {}),
  });

const stateOf = (savedJobId: number) =>
  resumeOf(database, savedJobId)?.review_state;

function reviewTasks() {
  return database
    .prepare("SELECT payload, status FROM task WHERE kind = ?")
    .all(REVIEW_RESUME_TASK_KIND)
    .map((row) => ({ ...row }));
}

describe("the review of a built resume", () => {
  test("waits after the build, with one task queued for it", async () => {
    const { job, resumeId } = await build();

    expect(stateOf(job.id)).toBe("waiting");
    expect(reviewTasks()).toEqual([
      { payload: JSON.stringify({ resumeId }), status: "queued" },
    ]);
  });

  test("stores the comments and done, and logs the call for the posting", async () => {
    const { job, resumeId } = await build();

    await drainTasks(database, handlers);

    expect(stateOf(job.id)).toBe("done");
    expect(listReviewFindings(database, resumeId)).toMatchObject([
      { position: 1, kind: "weak_fit", about: "bullet" },
      { position: 2, kind: "missing_keyword", keyword: "Kubernetes" },
    ]);
    const [aboutBullet] = listReviewFindings(database, resumeId);
    const [firstLine] =
      findShownResume(database, job.id)?.built?.content.jobs[0].lines ?? [];
    expect(aboutBullet.bank_bullet_id).toBe(firstLine.bankBulletId);
    expect(
      database
        .prepare(
          "SELECT posting_id FROM model_call WHERE feature = 'resume_review'",
        )
        .all()
        .map((row) => ({ ...row })),
    ).toEqual([{ posting_id: job.posting_id }]);
  });

  test("is over budget, with no model call, when the budget has no room", async () => {
    const { job, resumeId } = await build();
    spendAllowance(database);

    await review(resumeId);

    expect(stateOf(job.id)).toBe("over_budget");
    expect(models.claudeFeatures).toEqual([]);
    expect(listReviewFindings(database, resumeId)).toEqual([]);
  });

  test("calls the model past the budget when the task ignores it", async () => {
    const { job, resumeId } = await build();
    spendAllowance(database);

    await review(resumeId, true);

    expect(models.claudeFeatures).toEqual(["resume_review"]);
    expect(stateOf(job.id)).toBe("done");
  });

  test("changes nothing when the task runs again", async () => {
    const { job, resumeId } = await build();
    await review(resumeId);
    const before = listReviewFindings(database, resumeId);

    await review(resumeId);

    expect(stateOf(job.id)).toBe("done");
    expect(listReviewFindings(database, resumeId)).toEqual(before);
    expect(models.claudeFeatures).toEqual(["resume_review"]);
  });

  test("fails, with no model call, on a posting with no text", async () => {
    const { job, resumeId } = await build();
    database
      .prepare("UPDATE listing SET description = NULL WHERE posting_id = ?")
      .run(job.posting_id);

    await review(resumeId);

    expect(stateOf(job.id)).toBe("failed");
    expect(models.claudeFeatures).toEqual([]);
  });

  test("fails after its last try, and the resume stays built with its grade and PDF", async () => {
    const { job, resumeId } = await build();
    const built = resumeOf(database, job.id);
    models.failing = new Set(["resume_review"]);

    await runTick(database, NOW, handlers, STEPS);
    expect(stateOf(job.id)).toBe("waiting");
    for (let hour = 1; hour <= RETRY_HOURS; hour += 1) {
      await runTick(database, hoursAfter(NOW, hour), handlers, STEPS);
    }

    expect(reviewTasks()).toMatchObject([{ status: "failed" }]);
    expect(resumeOf(database, job.id)).toEqual({
      ...built,
      review_state: "failed",
    });
    expect(built).toMatchObject({ state: "built", grade: "D" });
    expect(findResumePdf(database, resumeId)?.length).toBeGreaterThan(0);
  });
});
