import type { Database } from "../database-connection.ts";
import { IS_AGENCY_SQL } from "./agency-queries.ts";
import { IS_CONTRACT_SQL } from "./contract-queries.ts";

const SETTING_ID = 1;

type SwitchColumn = "is_hiding_agencies" | "is_hiding_contracts";

// Search's two switches. Each is set on its own.
export type SearchSwitches = {
  readonly isHidingAgencies: boolean;
  readonly isHidingContracts: boolean;
};

function isSwitchOn(database: Database, column: SwitchColumn): boolean {
  const row = database
    .prepare(`SELECT ${column} AS is_on FROM search_setting WHERE id = ?`)
    .get(SETTING_ID) as { is_on: 0 | 1 } | undefined;
  return row?.is_on === 1;
}

// It stores the state asked for, so the same call twice changes nothing. A first
// row stores the other switch as off, and a later call leaves it as it is.
function storeSwitch(
  database: Database,
  column: SwitchColumn,
  isOn: boolean,
): void {
  const valueFor = (named: SwitchColumn) => (named === column && isOn ? 1 : 0);
  database
    .prepare(
      `INSERT INTO search_setting (id, is_hiding_agencies, is_hiding_contracts)
       VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET ${column} = excluded.${column}`,
    )
    .run(
      SETTING_ID,
      valueFor("is_hiding_agencies"),
      valueFor("is_hiding_contracts"),
    );
}

export function isHidingAgencies(database: Database): boolean {
  return isSwitchOn(database, "is_hiding_agencies");
}

export function isHidingContracts(database: Database): boolean {
  return isSwitchOn(database, "is_hiding_contracts");
}

export function readSearchSwitches(database: Database): SearchSwitches {
  return {
    isHidingAgencies: isHidingAgencies(database),
    isHidingContracts: isHidingContracts(database),
  };
}

export function setHidingAgencies(database: Database, isHiding: boolean): void {
  storeSwitch(database, "is_hiding_agencies", isHiding);
}

export function setHidingContracts(
  database: Database,
  isHiding: boolean,
): void {
  storeSwitch(database, "is_hiding_contracts", isHiding);
}

// Keeps a marked job out of Matches, Unverified, Low scores and their counts
// while its switch is on. It reads the setting itself, so a list and its count
// cannot differ. For a query that has posting.
function shownSql(markSql: string, column: SwitchColumn): string {
  return `
  NOT (
    ${markSql} = 1
    AND COALESCE(
      (SELECT search_setting.${column} FROM search_setting
        WHERE search_setting.id = ${String(SETTING_ID)}),
      0) = 1)`;
}

export const AGENCIES_SHOWN_SQL = shownSql(IS_AGENCY_SQL, "is_hiding_agencies");

export const CONTRACTS_SHOWN_SQL = shownSql(
  IS_CONTRACT_SQL,
  "is_hiding_contracts",
);
