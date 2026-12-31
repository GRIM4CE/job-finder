// The grades a build needs before it picks: the model is asked for those that
// are missing, and they are saved at once (record 0137).
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { UnusableAnswerError } from "@job-finder/anthropic-client/ask-claude";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import {
  findBulletGrades,
  insertBulletGrades,
  type NewBulletGrade,
} from "@job-finder/database/bullet-grade-queries";
import type { Database } from "@job-finder/database/database-connection";
import { type AskRow, quotesOf } from "@job-finder/database/deep-read-queries";
import { RESUME_FAILURE_REASONS } from "@job-finder/database/resume-queries";
import { postingLinesOf } from "@job-finder/posting-reading/posting-text";
import { gradedAsksOf } from "@job-finder/resume-building/bullet-wording";
import {
  type BulletToGrade,
  gradeBullets,
  type GradingInput,
} from "@job-finder/resume-building/grade-bullets";
import { errorMessage } from "@job-finder/utilities/error-message";

export type GradingDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly dailyCapDollars: number;
};

type Grading = GradingDependencies & {
  readonly postingId: number;
  readonly isBudgetIgnored: boolean;
  // Every ask of the save read, and the posting's text.
  readonly asks: readonly AskRow[];
  readonly description: string;
  // The wordings of the bank copy that can go on the resume.
  readonly bullets: readonly BulletToGrade[];
};

// What a call is sent: the asks that are graded, and the wordings that lack a
// grade for one of them. Undefined when none does.
function missingOf(
  database: Database,
  { asks, description, bullets }: Grading,
): GradingInput | undefined {
  const graded = gradedAsksOf(asks);
  const grades = new Set(
    findBulletGrades(
      database,
      graded.map(({ id }) => id),
    ).map((row) => `${row.ask_id} ${row.bank_bullet_id}`),
  );
  const missing = bullets.filter((bullet) =>
    graded.some((ask) => !grades.has(`${ask.id} ${bullet.id}`)),
  );
  if (missing.length === 0) {
    return undefined;
  }
  return {
    asks: graded.map((ask) => ({
      id: ask.id,
      name: ask.name,
      lines: postingLinesOf(quotesOf(ask), description),
    })),
    bullets: missing,
  };
}

// The error begins with the words the resume shows when the last try fails.
async function answeredGrades(
  database: Database,
  now: Date,
  { createClaudeClient, postingId }: Grading,
  input: GradingInput,
): Promise<NewBulletGrade[]> {
  try {
    const client = createClaudeClient({ database, now, postingId });
    return await gradeBullets(client, input);
  } catch (error) {
    const reason =
      error instanceof UnusableAnswerError
        ? RESUME_FAILURE_REASONS.unusableAnswer
        : RESUME_FAILURE_REASONS.noAnswer;
    throw new Error(`${reason} ${errorMessage(error)}`, { cause: error });
  }
}

// Says false when a call was needed and the budget left no room for it. A call
// that fails, or whose answer cannot be used, throws.
export async function gradeMissingBullets(
  database: Database,
  now: Date,
  grading: Grading,
): Promise<boolean> {
  const input = missingOf(database, grading);
  if (input === undefined) {
    return true;
  }
  if (isCallOverBudget(database, now, grading)) {
    return false;
  }
  const grades = await answeredGrades(database, now, grading, input);
  insertBulletGrades(database, grades, now);
  return true;
}
