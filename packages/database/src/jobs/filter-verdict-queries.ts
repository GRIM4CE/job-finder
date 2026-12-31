import type { Database } from "../database-connection.ts";

export type FilterRule = "closed" | "salary" | "location";

export type FilterOutcome = "pass" | "filtered";

export type NewFilterVerdict = {
  readonly postingId: number;
  readonly profileVersionId: number | undefined;
  readonly rule: FilterRule;
  readonly outcome: FilterOutcome;
  readonly reason: string;
  readonly createdAt: string;
};

// A verdict already stored for the same posting, rule and profile version is
// left as it is, so running a rule twice adds no row. No profile counts as one
// version.
export function insertFilterVerdict(
  database: Database,
  verdict: NewFilterVerdict,
): void {
  database
    .prepare(
      `INSERT OR IGNORE INTO filter_verdict
         (posting_id, profile_version_id, rule, outcome, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      verdict.postingId,
      verdict.profileVersionId ?? null,
      verdict.rule,
      verdict.outcome,
      verdict.reason,
      verdict.createdAt,
    );
}

// Whether the filter has answered for the posting at all.
export function hasFilterVerdict(
  database: Database,
  postingId: number,
): boolean {
  return (
    database
      .prepare("SELECT 1 FROM filter_verdict WHERE posting_id = ? LIMIT 1")
      .get(postingId) !== undefined
  );
}

// Under any profile version.
export function hasFilteredVerdict(
  database: Database,
  postingId: number,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM filter_verdict
          WHERE posting_id = ? AND outcome = 'filtered' LIMIT 1`,
      )
      .get(postingId) !== undefined
  );
}

// No profile counts as one version, as in insertFilterVerdict.
export function hasRuleVerdict(
  database: Database,
  postingId: number,
  rule: FilterRule,
  profileVersionId: number | undefined,
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM filter_verdict
          WHERE posting_id = ? AND rule = ?
            AND IFNULL(profile_version_id, 0) = ? LIMIT 1`,
      )
      .get(postingId, rule, profileVersionId ?? 0) !== undefined
  );
}
