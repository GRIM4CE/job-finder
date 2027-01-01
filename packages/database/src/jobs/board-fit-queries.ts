import type { Database } from "../database-connection.ts";

export type BoardFitRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly url: string;
  readonly title: string;
  readonly company: string;
  readonly location: string | null;
  readonly first_seen_at: string | null;
  readonly created_at: string;
};

export type NewBoardFit = {
  readonly url: string;
  readonly title: string;
  readonly company: string;
  readonly location: string | undefined;
  readonly firstSeenAt: string | undefined;
};

// None of these opens a transaction: the caller does.
export function deleteBoardFits(database: Database, postingId: number): void {
  database.prepare("DELETE FROM board_fit WHERE posting_id = ?").run(postingId);
}

// The rows are kept in the order given.
export function replaceBoardFits(
  database: Database,
  postingId: number,
  fits: readonly NewBoardFit[],
  now: Date,
): void {
  deleteBoardFits(database, postingId);
  const insert = database.prepare(
    `INSERT INTO board_fit
       (posting_id, url, title, company, location, first_seen_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const fit of fits) {
    insert.run(
      postingId,
      fit.url,
      fit.title,
      fit.company,
      fit.location ?? null,
      fit.firstSeenAt ?? null,
      now.toISOString(),
    );
  }
}

export function listBoardFits(
  database: Database,
  postingId: number,
): readonly BoardFitRow[] {
  return database
    .prepare("SELECT * FROM board_fit WHERE posting_id = ? ORDER BY id")
    .all(postingId) as BoardFitRow[];
}

export function findBoardFit(
  database: Database,
  postingId: number,
  fitId: number,
): BoardFitRow | undefined {
  return database
    .prepare("SELECT * FROM board_fit WHERE id = ? AND posting_id = ?")
    .get(fitId, postingId) as BoardFitRow | undefined;
}
