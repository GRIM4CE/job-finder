import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addBankVersionIfNewer } from "../../bank/bank-version-queries.ts";
import type { Database } from "../../database-connection.ts";
import {
  claimDueTask,
  completeTask,
  failTask,
} from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { findOrAddBankBullets } from "../bullet-grade-queries.ts";
import {
  hasOpenRatingTask,
  insertSkillRatings,
  listSkillRatings,
  type NewSkillRating,
  queueRatingTask,
  RATE_BULLETS_TASK_KIND,
} from "../skill-rating-queries.ts";

const NOW = new Date("2026-12-30T12:00:00.000Z");
const LATER = new Date("2026-12-30T13:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addCopy(fileVersion: string) {
  return addBankVersionIfNewer(database, {
    fileVersion,
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: "{}",
  }).outcome;
}

function tasks() {
  return database
    .prepare("SELECT kind, payload, status, run_after FROM task ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}

const queued = (payload = "{}") => ({
  kind: "rate_bullets",
  payload,
  status: "queued",
});

// The only queued task, taken as the worker takes it.
function claim() {
  const task = claimDueTask(database, LATER, [RATE_BULLETS_TASK_KIND]);
  if (task === undefined) {
    throw new Error("No rating task is due.");
  }
  return task;
}

describe("a copy of the bank", () => {
  test("queues one task when it is added, and none when it is the same or older", () => {
    expect(addCopy("1.0.0")).toBe("added");
    expect(tasks()).toMatchObject([queued()]);

    claim();
    completeTask(database, { id: 1, attempts: 1 }, LATER);

    expect(addCopy("1.0.0")).toBe("same");
    expect(addCopy("0.9.0")).toBe("older");
    expect(tasks()).toHaveLength(1);

    expect(addCopy("1.1.0")).toBe("added");
    expect(tasks()).toMatchObject([{ status: "done" }, queued()]);
  });

  test("does not double a queued task", () => {
    addCopy("1.0.0");
    addCopy("1.1.0");

    expect(tasks()).toMatchObject([queued()]);
  });

  test("queues a new one while a task runs, which may have read the copy before", () => {
    addCopy("1.0.0");
    claim();

    addCopy("1.1.0");

    expect(tasks()).toMatchObject([{ status: "running" }, queued()]);
  });
});

describe("queueRatingTask", () => {
  test("moves a queued task to now and past the budget, without a second one", () => {
    queueRatingTask(database, NOW, { isBudgetIgnored: false });

    queueRatingTask(database, LATER, { isBudgetIgnored: true });

    expect(tasks()).toEqual([
      { ...queued('{"ignoreBudget":true}'), run_after: LATER.toISOString() },
    ]);
  });

  test("leaves a queued task as it is when the budget is not ignored", () => {
    queueRatingTask(database, NOW, { isBudgetIgnored: true });

    queueRatingTask(database, LATER, { isBudgetIgnored: false });

    expect(tasks()).toEqual([
      { ...queued('{"ignoreBudget":true}'), run_after: NOW.toISOString() },
    ]);
  });
});

describe("hasOpenRatingTask", () => {
  test("says a queued or a running task is open, and a finished one is not", () => {
    expect(hasOpenRatingTask(database)).toBe(false);
    queueRatingTask(database, NOW, { isBudgetIgnored: false });
    expect(hasOpenRatingTask(database)).toBe(true);

    const task = claim();
    expect(hasOpenRatingTask(database)).toBe(true);

    failTask(database, task, "The service is down.", LATER);
    expect(hasOpenRatingTask(database)).toBe(true);
    database.exec("UPDATE task SET status = 'failed'");
    expect(hasOpenRatingTask(database)).toBe(false);
  });
});

describe("the stored ratings", () => {
  function addBullet() {
    addCopy("1.0.0");
    const [row] = findOrAddBankBullets(database, {
      bankVersionId: 1,
      bullets: [{ key: "a-bullet", text: "Led a team." }],
      now: NOW,
    });
    return row.id;
  }

  const rating = (
    bankBulletId: number,
    changes: Partial<NewSkillRating> = {},
  ): NewSkillRating => ({
    skillKey: "skill:mentoring",
    bankBulletId,
    match: "full",
    reason: "The line leads a team.",
    ...changes,
  });

  test("are read with the wording each is of, and a pair keeps its first", () => {
    const id = addBullet();
    insertSkillRatings(database, [rating(id)], NOW);

    insertSkillRatings(
      database,
      [
        rating(id, { match: "none", reason: null }),
        rating(id, { skillKey: "skill:testing", match: "none", reason: null }),
      ],
      LATER,
    );

    expect(listSkillRatings(database).map((row) => ({ ...row }))).toEqual([
      {
        id: 1,
        skill_key: "skill:mentoring",
        bank_bullet_id: id,
        match: "full",
        reason: "The line leads a team.",
        created_at: NOW.toISOString(),
        bullet_key: "a-bullet",
        text: "Led a team.",
      },
      expect.objectContaining({
        skill_key: "skill:testing",
        match: "none",
        reason: null,
      }),
    ]);
  });

  test("are saved all or none", () => {
    const id = addBullet();

    expect(() => {
      insertSkillRatings(
        database,
        [rating(id), rating(id + 1, { skillKey: "skill:testing" })],
        NOW,
      );
    }).toThrow();

    expect(listSkillRatings(database)).toEqual([]);
  });
});
