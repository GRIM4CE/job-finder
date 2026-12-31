// A built resume's review: its state on the resume and one row for each comment
// (record 0150).
import { type Database, runInTransaction } from "../database-connection.ts";
import { queueTask } from "../mail/task-queries.ts";

// The payload is JSON: {"resumeId": <id>}, with "ignoreBudget": true when the
// owner asked (record 0082).
export const REVIEW_RESUME_TASK_KIND = "review_resume";

export type ReviewState = "waiting" | "done" | "over_budget" | "failed";

export type ReviewKind =
  "awkward_wording" | "weak_fit" | "missing_keyword" | "repetition";

export type ReviewSubject = "bullet" | "summary" | "keyword";

export type ReviewFindingRow = {
  readonly id: number;
  readonly resume_id: number;
  // Its place on the card, from 1.
  readonly position: number;
  readonly kind: ReviewKind;
  readonly about: ReviewSubject;
  // Set when it is about a bullet.
  readonly bank_bullet_id: number | null;
  // The posting's words, set when it is about a keyword.
  readonly keyword: string | null;
  readonly note: string;
  // The batch it is archived in, null while it is not.
  readonly archive_id: number | null;
};

export type NewReviewFinding = {
  readonly kind: ReviewKind;
  readonly about: ReviewSubject;
  readonly bankBulletId: number | null;
  readonly keyword: string | null;
  readonly note: string;
};

export type ReviewEnd =
  // The comments in the card's order.
  | { readonly state: "done"; readonly findings: readonly NewReviewFinding[] }
  | { readonly state: "over_budget" }
  | { readonly state: "failed" };

function insertFindings(
  database: Database,
  resumeId: number,
  findings: readonly NewReviewFinding[],
): void {
  const insert = database.prepare(
    `INSERT INTO review_finding
       (resume_id, position, kind, about, bank_bullet_id, keyword, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [index, finding] of findings.entries()) {
    insert.run(
      resumeId,
      index + 1,
      finding.kind,
      finding.about,
      finding.bankBulletId,
      finding.keyword,
      finding.note,
    );
  }
}

// The state and the rows, all or nothing. A review that is not waiting is left
// as it is.
export function finishReview(
  database: Database,
  resumeId: number,
  end: ReviewEnd,
): void {
  runInTransaction(database, () => {
    const ended = database
      .prepare(
        `UPDATE resume SET review_state = ?
          WHERE id = ? AND review_state = 'waiting'`,
      )
      .run(end.state, resumeId);
    if (ended.changes > 0 && end.state === "done") {
      insertFindings(database, resumeId, end.findings);
    }
  });
}

// Asks again for a review that failed or was skipped, past the budget.
export function retryReview(
  database: Database,
  resumeId: number,
  now: Date,
): void {
  runInTransaction(database, () => {
    const asked = database
      .prepare(
        `UPDATE resume SET review_state = 'waiting'
          WHERE id = ? AND review_state IN ('over_budget', 'failed')`,
      )
      .run(resumeId);
    if (asked.changes > 0) {
      const payload = { resumeId, ignoreBudget: true };
      queueTask(database, REVIEW_RESUME_TASK_KIND, payload, now, now);
    }
  });
}

export function listReviewFindings(
  database: Database,
  resumeId: number,
): ReviewFindingRow[] {
  return database
    .prepare(
      "SELECT * FROM review_finding WHERE resume_id = ? ORDER BY position",
    )
    .all(resumeId) as ReviewFindingRow[];
}
