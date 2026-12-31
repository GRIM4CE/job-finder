import type { Database } from "../database-connection.ts";

const GOAL_ID = 1;
const DEFAULT_GOAL = 10;

export function readWeeklyGoal(database: Database): number {
  const row = database
    .prepare("SELECT goal FROM weekly_goal WHERE id = ?")
    .get(GOAL_ID) as { goal: number } | undefined;
  return row?.goal ?? DEFAULT_GOAL;
}

// It stores the number asked for, so the same call twice changes nothing.
export function saveWeeklyGoal(database: Database, goal: number): void {
  database
    .prepare(
      `INSERT INTO weekly_goal (id, goal) VALUES (?, ?)
       ON CONFLICT (id) DO UPDATE SET goal = excluded.goal`,
    )
    .run(GOAL_ID, goal);
}
