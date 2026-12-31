import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findBulletGrades,
  findOrAddBankBullets,
  insertBulletGrades,
  type NewBulletGrade,
} from "../bullet-grade-queries.ts";
import { addBank, addSavedWithText, addSaveRead, NOW } from "./resume-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

// One ask of a save read, and one wording of the bank.
function addPair(): { askId: number; bankBulletId: number } {
  const bankVersionId = addBank(database);
  const job = addSavedWithText(database);
  const { askId } = addSaveRead(database, job.posting_id);
  const [bullet] = findOrAddBankBullets(database, {
    bankVersionId,
    bullets: [{ key: "one", text: "Led a team." }],
    now: NOW,
  });
  return { askId, bankBulletId: bullet.id };
}

const gradeOf = (
  pair: { askId: number; bankBulletId: number },
  match: NewBulletGrade["match"],
): NewBulletGrade => ({ ...pair, match, reason: `It is ${match}.` });

describe("the grades of bullets", () => {
  test("are found by their asks", () => {
    const pair = addPair();

    insertBulletGrades(database, [gradeOf(pair, "soft")], NOW);

    expect(findBulletGrades(database, [pair.askId])).toEqual([
      expect.objectContaining({
        ask_id: pair.askId,
        bank_bullet_id: pair.bankBulletId,
        match: "soft",
        reason: "It is soft.",
        created_at: NOW.toISOString(),
      }),
    ]);
    expect(findBulletGrades(database, [pair.askId + 1])).toEqual([]);
  });

  test("are never changed: a pair graded again keeps the first", () => {
    const pair = addPair();
    insertBulletGrades(database, [gradeOf(pair, "soft")], NOW);

    insertBulletGrades(database, [gradeOf(pair, "full")], NOW);

    expect(findBulletGrades(database, [pair.askId])).toMatchObject([
      { match: "soft" },
    ]);
  });

  test("are saved all together or not at all", () => {
    const pair = addPair();
    const missing = { ...pair, bankBulletId: pair.bankBulletId + 1 };

    expect(() =>
      insertBulletGrades(
        database,
        [gradeOf(pair, "full"), gradeOf(missing, "full")],
        NOW,
      ),
    ).toThrow(/FOREIGN KEY/);
    expect(findBulletGrades(database, [pair.askId])).toEqual([]);
  });
});
