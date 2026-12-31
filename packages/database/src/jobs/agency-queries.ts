import type { Database } from "../database-connection.ts";
import { companyKeySql } from "./owner-text-rules.ts";
import {
  hasPostingMark,
  insertPostingMark,
  type MarkTable,
  postingMarkSql,
} from "./posting-mark-queries.ts";

const AGENCY_MARK: MarkTable = { table: "agency_check", column: "is_agency" };

// For a query that has posting: 1 when the job is an agency's, else 0. The
// owner's choice for the company comes first, then the app's mark for this one
// posting.
export const IS_AGENCY_SQL = `
  COALESCE(
    (SELECT company_agency.is_agency FROM company_agency
      WHERE company_agency.company_key = ${companyKeySql("posting")}),
    ${postingMarkSql(AGENCY_MARK)},
    0)`;

type CompanyAgencyChoice = {
  readonly postingId: number;
  readonly isAgency: boolean;
  readonly now: string;
};

// Stores the owner's choice for the posting's company, over an earlier one.
// False, with nothing written, when there is no such posting.
export function setCompanyAgency(
  database: Database,
  { postingId, isAgency, now }: CompanyAgencyChoice,
): boolean {
  const result = database
    .prepare(
      `INSERT INTO company_agency (company_key, is_agency, updated_at)
       SELECT ${companyKeySql("posting")}, ?, ? FROM posting WHERE id = ?
       ON CONFLICT (company_key) DO UPDATE
         SET is_agency = excluded.is_agency,
             updated_at = excluded.updated_at`,
    )
    .run(isAgency ? 1 : 0, now, postingId);
  return result.changes > 0;
}

export function hasAgencyMark(database: Database, postingId: number): boolean {
  return hasPostingMark(database, AGENCY_MARK, postingId);
}

export function insertAgencyMark(
  database: Database,
  mark: {
    readonly postingId: number;
    readonly isAgency: boolean;
    readonly now: string;
  },
): void {
  insertPostingMark(database, AGENCY_MARK, {
    postingId: mark.postingId,
    isMarked: mark.isAgency,
    now: mark.now,
  });
}
