import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { findOrAddBankBullets } from "../resumes/bullet-grade-queries.ts";
import {
  findBuildingResume,
  findResume,
  finishResume,
  type ResumeEnd,
  startResume,
} from "../resumes/resume-queries.ts";
import {
  finishReview,
  listReviewFindings,
  type NewReviewFinding,
  retryReview,
  type ReviewEnd,
} from "../resumes/review-finding-queries.ts";
import {
  A_PDF,
  addBank,
  addSavedWithText,
  addSaveRead,
  NOW,
} from "../resumes/tests/resume-state.ts";
import type { Database } from "../database-connection.ts";
import { openTestDatabase } from "../test-database.ts";

const LATER = new Date("2026-12-11T12:00:00.000Z");

const BUILT: ResumeEnd = {
  ...A_PDF,
  state: "built",
  content: { jobs: [], projects: [] },
  grade: "B",
  bullets: [],
  asks: [],
  topGaps: [],
};

let database: Database;
let resumeId: number;

beforeEach(() => {
  database = openTestDatabase();
  addBank(database);
  const job = addSavedWithText(database);
  addSaveRead(database, job.posting_id);
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  resumeId = findBuildingResume(database, job.posting_id)?.id ?? 0;
  database.exec("DELETE FROM task");
});

afterEach(() => {
  database.close();
});

function reviewStateOf() {
  return findResume(database, resumeId)?.review_state;
}

function reviewTasks() {
  return database
    .prepare("SELECT kind, payload, status, run_after FROM task ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}

function commentAbout(
  note: string,
  facts: Partial<NewReviewFinding> = {},
): NewReviewFinding {
  return {
    kind: "weak_fit",
    about: "summary",
    bankBulletId: null,
    keyword: null,
    note,
    ...facts,
  };
}

// A built resume whose review has ended, with no task waiting.
function reviewEnded(end: ReviewEnd): void {
  finishResume(database, resumeId, BUILT, NOW);
  finishReview(database, resumeId, end);
  database.exec("DELETE FROM task");
}

describe("finishResume and the review", () => {
  test("a built resume waits for its review, with one task queued that keeps the budget", () => {
    finishResume(database, resumeId, BUILT, NOW);

    expect(reviewStateOf()).toBe("waiting");
    expect(reviewTasks()).toEqual([
      {
        kind: "review_resume",
        payload: JSON.stringify({ resumeId }),
        status: "queued",
        run_after: NOW.toISOString(),
      },
    ]);
  });

  test.each<ResumeEnd>([
    { state: "failed", lastError: "It broke." },
    { state: "over_budget" },
  ])("a build that ends $state gets no review and no task", (end) => {
    finishResume(database, resumeId, end, NOW);

    expect(reviewStateOf()).toBeNull();
    expect(reviewTasks()).toEqual([]);
  });
});

describe("finishReview", () => {
  test("stores the state and the comments in their order", () => {
    finishResume(database, resumeId, BUILT, NOW);
    const [bullet] = findOrAddBankBullets(database, {
      bankVersionId: 1,
      bullets: [{ key: "lumen-feed", text: "Built a feed." }],
      now: NOW,
    });

    finishReview(database, resumeId, {
      state: "done",
      findings: [
        commentAbout("The feed bullet is vague.", {
          kind: "awkward_wording",
          about: "bullet",
          bankBulletId: bullet.id,
        }),
        commentAbout("The posting asks for GraphQL.", {
          kind: "missing_keyword",
          about: "keyword",
          keyword: "GraphQL",
        }),
      ],
    });

    expect(reviewStateOf()).toBe("done");
    expect(listReviewFindings(database, resumeId)).toMatchObject([
      {
        position: 1,
        kind: "awkward_wording",
        about: "bullet",
        bank_bullet_id: bullet.id,
        keyword: null,
        note: "The feed bullet is vague.",
      },
      {
        position: 2,
        kind: "missing_keyword",
        about: "keyword",
        bank_bullet_id: null,
        keyword: "GraphQL",
        note: "The posting asks for GraphQL.",
      },
    ]);
  });

  test("changes nothing on a review that is not waiting", () => {
    reviewEnded({ state: "done", findings: [commentAbout("The first.")] });

    finishReview(database, resumeId, {
      state: "done",
      findings: [commentAbout("The second.")],
    });
    finishReview(database, resumeId, { state: "failed" });

    expect(reviewStateOf()).toBe("done");
    expect(listReviewFindings(database, resumeId)).toMatchObject([
      { note: "The first." },
    ]);
  });
});

describe("retryReview", () => {
  test.each<ReviewEnd>([{ state: "failed" }, { state: "over_budget" }])(
    "sets a $state review to waiting and queues one task that ignores the budget",
    (end) => {
      reviewEnded(end);

      retryReview(database, resumeId, LATER);
      retryReview(database, resumeId, LATER);

      expect(reviewStateOf()).toBe("waiting");
      expect(reviewTasks()).toEqual([
        {
          kind: "review_resume",
          payload: JSON.stringify({ resumeId, ignoreBudget: true }),
          status: "queued",
          run_after: LATER.toISOString(),
        },
      ]);
    },
  );

  test("does nothing for a review that is waiting", () => {
    finishResume(database, resumeId, BUILT, NOW);
    database.exec("DELETE FROM task");

    retryReview(database, resumeId, LATER);

    expect(reviewStateOf()).toBe("waiting");
    expect(reviewTasks()).toEqual([]);
  });

  test("does nothing for a review that is done", () => {
    reviewEnded({ state: "done", findings: [] });

    retryReview(database, resumeId, LATER);

    expect(reviewStateOf()).toBe("done");
    expect(reviewTasks()).toEqual([]);
  });
});
