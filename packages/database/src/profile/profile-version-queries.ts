import { type Database, runInTransaction } from "../database-connection.ts";
import { queueProfileFilterTask } from "./profile-filter-task.ts";
import type { ProfilePicks } from "./profile-picks.ts";
import { queueRoleSuggestionTask } from "./suggested-role-queries.ts";

// Nothing writes or reads the two home columns any more.
export type ProfileVersionRow = {
  readonly id: number;
  readonly body: string;
  readonly minimum_salary_cents: number | null;
  readonly home_city: string | null;
  readonly home_country: string | null;
  // The JSON of ProfilePicks, which picksOf reads.
  readonly picks: string | null;
  readonly created_at: string;
};

export type NewProfileVersion = {
  readonly body: string;
  readonly minimumSalaryCents: number | undefined;
  readonly picks?: ProfilePicks;
  readonly createdAt: string;
};

// Versions are append-only: never add a query that updates or
// deletes one. A new one may queue the filters' sorting and suggested roles.
export function insertProfileVersion(
  database: Database,
  version: NewProfileVersion,
): ProfileVersionRow {
  return runInTransaction(database, () => {
    const row = database
      .prepare(
        `INSERT INTO profile_version (body, minimum_salary_cents, picks, created_at)
         VALUES (?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        version.body,
        version.minimumSalaryCents ?? null,
        version.picks === undefined ? null : JSON.stringify(version.picks),
        version.createdAt,
      ) as ProfileVersionRow;
    queueProfileFilterTask(database, new Date(version.createdAt), {
      isBudgetIgnored: false,
    });
    queueRoleSuggestionTask(database, new Date(version.createdAt));
    return row;
  });
}

export function findLatestProfileVersion(
  database: Database,
): ProfileVersionRow | undefined {
  return database
    .prepare("SELECT * FROM profile_version ORDER BY id DESC LIMIT 1")
    .get() as ProfileVersionRow | undefined;
}
