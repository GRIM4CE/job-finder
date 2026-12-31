import type { Database } from "../database-connection.ts";
import { IS_AGENCY_SQL } from "./agency-queries.ts";

const SETTING_ID = 1;

export function isHidingAgencies(database: Database): boolean {
  const row = database
    .prepare("SELECT is_hiding_agencies FROM search_setting WHERE id = ?")
    .get(SETTING_ID) as { is_hiding_agencies: 0 | 1 } | undefined;
  return row?.is_hiding_agencies === 1;
}

// It stores the state asked for, so the same call twice changes nothing.
export function setHidingAgencies(database: Database, isHiding: boolean): void {
  database
    .prepare(
      `INSERT INTO search_setting (id, is_hiding_agencies) VALUES (?, ?)
       ON CONFLICT (id) DO UPDATE
         SET is_hiding_agencies = excluded.is_hiding_agencies`,
    )
    .run(SETTING_ID, isHiding ? 1 : 0);
}

// Keeps an agency's job out of Matches, Unverified, Low scores and their counts
// while the setting is on. It reads the setting itself, so a list and its count
// cannot differ. For a query that has posting.
export const AGENCIES_SHOWN_SQL = `
  NOT (
    ${IS_AGENCY_SQL} = 1
    AND COALESCE(
      (SELECT search_setting.is_hiding_agencies FROM search_setting
        WHERE search_setting.id = ${String(SETTING_ID)}),
      0) = 1)`;
