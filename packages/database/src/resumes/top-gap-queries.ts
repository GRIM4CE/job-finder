// What the top of each built resume lacks, one row for each missing piece.
import type { Database } from "../database-connection.ts";
import type { AskKind, AskRow } from "../jobs/deep-read-queries.ts";

export type TopGapKind =
  "no_fit_phrase" | "no_result_line" | "no_bullet" | "few_result_lines";

export type NewTopGap = {
  readonly kind: TopGapKind;
  // Null for few_result_lines.
  readonly askId: number | null;
  // The bullet that could carry a line, for no_result_line alone.
  readonly bankBulletId: number | null;
};

type NoAsk = {
  readonly ask_id: null;
  readonly name: null;
  readonly ask_kind: null;
  readonly label: null;
  readonly position: null;
  readonly quotes: null;
};

type OfAsk = Pick<AskRow, "name" | "label" | "position" | "quotes"> & {
  readonly ask_id: number;
  readonly ask_kind: AskKind;
};

type NoBullet = {
  readonly bank_bullet_id: null;
  readonly bullet_key: null;
  readonly text: null;
};

type OfBullet = {
  readonly bank_bullet_id: number;
  readonly bullet_key: string;
  // As the file has it, brackets included.
  readonly text: string;
};

// A row with what the save read holds of its ask, and what the bank holds of
// its bullet.
export type TopGapRow = {
  readonly id: number;
  readonly resume_id: number;
} & (
  | ({ readonly kind: "few_result_lines" } & NoAsk & NoBullet)
  | ({ readonly kind: "no_fit_phrase" | "no_bullet" } & OfAsk & NoBullet)
  | ({ readonly kind: "no_result_line" } & OfAsk & OfBullet)
);

export function insertTopGaps(
  database: Database,
  resumeId: number,
  gaps: readonly NewTopGap[],
): void {
  const insert = database.prepare(
    `INSERT INTO resume_top_gap (resume_id, kind, ask_id, bank_bullet_id)
     VALUES (?, ?, ?, ?)`,
  );
  for (const { kind, askId, bankBulletId } of gaps) {
    insert.run(resumeId, kind, askId, bankBulletId);
  }
}

// In the order they were written.
export function findTopGaps(database: Database, resumeId: number): TopGapRow[] {
  return database
    .prepare(
      `SELECT resume_top_gap.*, ask.name, ask.kind AS ask_kind, ask.label,
              ask.position, ask.quotes, bank_bullet.bullet_key, bank_bullet.text
         FROM resume_top_gap
         LEFT JOIN ask ON ask.id = resume_top_gap.ask_id
         LEFT JOIN bank_bullet
           ON bank_bullet.id = resume_top_gap.bank_bullet_id
        WHERE resume_top_gap.resume_id = ? ORDER BY resume_top_gap.id`,
    )
    .all(resumeId) as TopGapRow[];
}
