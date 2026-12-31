// A model's review of a built resume, a task of its own that never changes the
// build (record 0150).
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import type { Database } from "@job-finder/database/database-connection";
import { postingTextOf } from "@job-finder/database/posting-text";
import {
  findResume,
  findSavedJob,
  type ResumeRow,
} from "@job-finder/database/resume-queries";
import {
  finishReview,
  REVIEW_RESUME_TASK_KIND,
  type ReviewEnd,
} from "@job-finder/database/review-finding-queries";
import { contentOf } from "@job-finder/database/stored-resume-content";
import { reviewResume } from "@job-finder/resume-building/review-resume";
import { isFilled } from "@job-finder/utilities/text-checks";
import type { GradingDependencies } from "./bullet-grading-step.ts";
import { readResumeTask, type ResumeTask } from "./resume-task.ts";
import type { TaskHandler } from "./tick.ts";

// A call that fails, or whose answer cannot be used, throws.
async function reviewEndOf(
  database: Database,
  now: Date,
  resume: ResumeRow,
  review: GradingDependencies & Pick<ResumeTask, "isBudgetIgnored">,
): Promise<ReviewEnd> {
  const postingId = findSavedJob(database, resume.saved_job_id)?.posting_id;
  const description = postingTextOf(database, postingId ?? 0)?.description;
  if (!isFilled(description)) {
    return { state: "failed" };
  }
  if (isCallOverBudget(database, now, review)) {
    return { state: "over_budget" };
  }
  const client = review.createClaudeClient({ database, now, postingId });
  const content = contentOf(resume.content ?? "");
  const findings = await reviewResume(client, { description, content });
  return { state: "done", findings };
}

// A resume that is not built, or whose review is not waiting, is left as it is.
export function createReviewResume(
  dependencies: GradingDependencies,
): TaskHandler {
  return async (database, now, payload) => {
    const task = readResumeTask(payload, REVIEW_RESUME_TASK_KIND);
    const resume = findResume(database, task.resumeId);
    if (resume?.state !== "built" || resume.review_state !== "waiting") {
      return;
    }
    const { isBudgetIgnored } = task;
    const review = { ...dependencies, isBudgetIgnored };
    const end = await reviewEndOf(database, now, resume, review);
    finishReview(database, resume.id, end);
  };
}

export function failReviewResume(
  database: Database,
  _now: Date,
  payload: unknown,
): void {
  const { resumeId } = readResumeTask(payload, REVIEW_RESUME_TASK_KIND);
  finishReview(database, resumeId, { state: "failed" });
}
