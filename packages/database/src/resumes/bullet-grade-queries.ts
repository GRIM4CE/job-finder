import { type Database, runInTransaction } from "../database-connection.ts";

// One wording of one bullet, added the first time a build meets it.
export type BankBulletRow = {
  readonly id: number;
  readonly bullet_key: string;
  readonly text: string;
  readonly first_bank_version_id: number;
  readonly created_at: string;
};

export type BankBulletsOfCopy = {
  readonly bankVersionId: number;
  // The bullet's permanent id in the file, and its words with their brackets.
  readonly bullets: readonly {
    readonly key: string;
    readonly text: string;
  }[];
  readonly now: Date;
};

// A row for each bullet given, in their order. A key met before with the same
// words keeps the row it has.
export function findOrAddBankBullets(
  database: Database,
  { bankVersionId, bullets, now }: BankBulletsOfCopy,
): BankBulletRow[] {
  return runInTransaction(database, () => {
    const insert = database.prepare(
      `INSERT INTO bank_bullet
         (bullet_key, text, first_bank_version_id, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (bullet_key, text) DO NOTHING`,
    );
    const select = database.prepare(
      "SELECT * FROM bank_bullet WHERE bullet_key = ? AND text = ?",
    );
    return bullets.map(({ key, text }) => {
      insert.run(key, text, bankVersionId, now.toISOString());
      return select.get(key, text) as BankBulletRow;
    });
  });
}

export type BulletGradeRow = {
  readonly id: number;
  readonly ask_id: number;
  readonly bank_bullet_id: number;
  readonly match: "full" | "soft" | "touches" | "none";
  // Null when the match is none.
  readonly reason: string | null;
  readonly created_at: string;
};

export type NewBulletGrade = {
  readonly askId: number;
  readonly bankBulletId: number;
  readonly match: BulletGradeRow["match"];
  readonly reason: string | null;
};

// All or nothing. A grade is never changed: a pair that has one keeps it.
export function insertBulletGrades(
  database: Database,
  grades: readonly NewBulletGrade[],
  now: Date,
): void {
  runInTransaction(database, () => {
    const insert = database.prepare(
      `INSERT INTO bullet_grade
         (ask_id, bank_bullet_id, match, reason, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (ask_id, bank_bullet_id) DO NOTHING`,
    );
    for (const { askId, bankBulletId, match, reason } of grades) {
      insert.run(askId, bankBulletId, match, reason, now.toISOString());
    }
  });
}

export function findBulletGrades(
  database: Database,
  askIds: readonly number[],
): BulletGradeRow[] {
  return database
    .prepare(
      `SELECT * FROM bullet_grade
        WHERE ask_id IN (SELECT value FROM json_each(?))
        ORDER BY id`,
    )
    .all(JSON.stringify(askIds)) as BulletGradeRow[];
}
