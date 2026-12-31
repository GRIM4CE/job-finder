import type { Database } from "../database-connection.ts";
import { companyKeySql } from "./owner-text-rules.ts";

// For a query that has posting: 1 when the job is an agency's, else 0. The
// owner's choice for the company comes first, then the app's mark for this one
// posting.
export const IS_AGENCY_SQL = `
  COALESCE(
    (SELECT company_agency.is_agency FROM company_agency
      WHERE company_agency.company_key = ${companyKeySql("posting")}),
    (SELECT agency_check.is_agency FROM agency_check
      WHERE agency_check.posting_id = posting.id),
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
  return (
    database
      .prepare("SELECT 1 FROM agency_check WHERE posting_id = ?")
      .get(postingId) !== undefined
  );
}

// A mark already stored for the posting is kept, so a second run adds no row.
export function insertAgencyMark(
  database: Database,
  mark: {
    readonly postingId: number;
    readonly isAgency: boolean;
    readonly now: string;
  },
): void {
  database
    .prepare(
      `INSERT OR IGNORE INTO agency_check (posting_id, is_agency, created_at)
       VALUES (?, ?, ?)`,
    )
    .run(mark.postingId, mark.isAgency ? 1 : 0, mark.now);
}
