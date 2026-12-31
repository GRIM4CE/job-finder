// The ratings of the bank's bullets against the skill list, and the task that
// makes them (record 0178).
import { type Database, runInTransaction } from "../database-connection.ts";
import { hasOpenTask, queueOneTask } from "../mail/task-queries.ts";
import type { BankBulletRow } from "./bullet-grade-queries.ts";

export const RATE_BULLETS_TASK_KIND = "rate_bullets";

export type SkillRatingRow = {
  readonly id: number;
  // As AskedSkill.key, such as "skill:testing".
  readonly skill_key: string;
  readonly bank_bullet_id: number;
  readonly match: "full" | "soft" | "touches" | "none";
  // Null when the match is none.
  readonly reason: string | null;
  readonly created_at: string;
};

export type NewSkillRating = {
  readonly skillKey: string;
  readonly bankBulletId: number;
  readonly match: SkillRatingRow["match"];
  readonly reason: string | null;
};

// A rating with the wording it is of.
export type StoredSkillRating = SkillRatingRow &
  Pick<BankBulletRow, "bullet_key" | "text">;

// All or nothing. A rating is never changed: a pair that has one keeps it.
export function insertSkillRatings(
  database: Database,
  ratings: readonly NewSkillRating[],
  now: Date,
): void {
  runInTransaction(database, () => {
    const insert = database.prepare(
      `INSERT INTO skill_rating
         (skill_key, bank_bullet_id, match, reason, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (skill_key, bank_bullet_id) DO NOTHING`,
    );
    for (const { skillKey, bankBulletId, match, reason } of ratings) {
      insert.run(skillKey, bankBulletId, match, reason, now.toISOString());
    }
  });
}

export function listSkillRatings(database: Database): StoredSkillRating[] {
  return database
    .prepare(
      `SELECT skill_rating.*, bank_bullet.bullet_key, bank_bullet.text
         FROM skill_rating
         JOIN bank_bullet ON bank_bullet.id = skill_rating.bank_bullet_id
        ORDER BY skill_rating.id`,
    )
    .all() as StoredSkillRating[];
}

// A queued one stands for a new one, as queueOneTask says.
export function queueRatingTask(
  database: Database,
  now: Date,
  options: { readonly isBudgetIgnored: boolean },
): void {
  queueOneTask(database, RATE_BULLETS_TASK_KIND, now, options);
}

// Queued or running.
export function hasOpenRatingTask(database: Database): boolean {
  return hasOpenTask(database, RATE_BULLETS_TASK_KIND);
}
