import type { Database } from "../database-connection.ts";
import {
  hasPostingMark,
  insertPostingMark,
  type MarkTable,
  postingMarkSql,
} from "./posting-mark-queries.ts";

const CONTRACT_MARK: MarkTable = {
  table: "contract_check",
  column: "is_contract",
};

// For a query that has posting: 1 when the app marked the job a contract, else
// 0. The owner cannot change the mark.
export const IS_CONTRACT_SQL = `
  COALESCE(${postingMarkSql(CONTRACT_MARK)}, 0)`;

export function hasContractMark(
  database: Database,
  postingId: number,
): boolean {
  return hasPostingMark(database, CONTRACT_MARK, postingId);
}

export function insertContractMark(
  database: Database,
  mark: {
    readonly postingId: number;
    readonly isContract: boolean;
    readonly now: string;
  },
): void {
  insertPostingMark(database, CONTRACT_MARK, {
    postingId: mark.postingId,
    isMarked: mark.isContract,
    now: mark.now,
  });
}
