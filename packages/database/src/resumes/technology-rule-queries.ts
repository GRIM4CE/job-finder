import type { Database } from "../database-connection.ts";

export type TechnologyPairRow = {
  readonly id: number;
  readonly technology: string;
  readonly counts_for: string;
  readonly strength: "proof" | "close";
  readonly is_both_ways: 0 | 1;
  readonly created_at: string;
};

export type NewTechnologyPair = {
  readonly technology: string;
  readonly countsFor: string;
  readonly strength: TechnologyPairRow["strength"];
  readonly isBothWays: boolean;
};

// In the order they were added, the newest last.
export function listTechnologyPairs(database: Database): TechnologyPairRow[] {
  return database
    .prepare("SELECT * FROM technology_pair ORDER BY id")
    .all() as TechnologyPairRow[];
}

export function insertTechnologyPair(
  database: Database,
  pair: NewTechnologyPair,
  createdAt: string,
): void {
  database
    .prepare(
      `INSERT INTO technology_pair
         (technology, counts_for, strength, is_both_ways, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      pair.technology,
      pair.countsFor,
      pair.strength,
      Number(pair.isBothWays),
      createdAt,
    );
}

// One that is already gone is no error.
export function deleteTechnologyPair(database: Database, id: number): void {
  database.prepare("DELETE FROM technology_pair WHERE id = ?").run(id);
}

export type TermSwapRow = {
  readonly id: number;
  readonly term: string;
  readonly equal_term: string;
  readonly created_at: string;
};

export type NewTermSwap = {
  readonly term: string;
  readonly equalTerm: string;
};

// In the order they were added, the newest last.
export function listTermSwaps(database: Database): TermSwapRow[] {
  return database
    .prepare("SELECT * FROM term_swap ORDER BY id")
    .all() as TermSwapRow[];
}

export function insertTermSwap(
  database: Database,
  swap: NewTermSwap,
  createdAt: string,
): void {
  database
    .prepare(
      "INSERT INTO term_swap (term, equal_term, created_at) VALUES (?, ?, ?)",
    )
    .run(swap.term, swap.equalTerm, createdAt);
}

// One that is already gone is no error.
export function deleteTermSwap(database: Database, id: number): void {
  database.prepare("DELETE FROM term_swap WHERE id = ?").run(id);
}
