import type { Database } from "../../database-connection.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { insertWaitingListing, saveListingRead } from "../listing-queries.ts";
import { insertPosting, type PostingRow } from "../posting-queries.ts";
import { insertSavedJob } from "../saved-job-queries.ts";

export const SAVED_AT = "2026-12-10T09:30:00.123Z";
// The moment the feeds are read at: every date here is under 48 hours old.
export const VIEWED_AT = new Date("2026-12-10T12:00:00.000Z");
export const LATER = "2026-12-10T11:00:00.000Z";

// A read listing shows in New only with a verdict, and none of them filtered.
export function addReadListing(database: Database, postingId: number): void {
  insertWaitingListing(database, postingId, SAVED_AT);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: undefined,
      industry: undefined,
      postedAt: undefined,
    },
    SAVED_AT,
  );
  for (const rule of ["closed", "salary"] as const) {
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule,
      outcome: "pass",
      reason: "Passes.",
      createdAt: SAVED_AT,
    });
  }
}

export function addPosting(database: Database, key: string): PostingRow {
  const posting = insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: "Northwind Labs",
    location: "Remote",
    url: `https://jobs.example.com/${key}`,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  });
  addReadListing(database, posting.id);
  return posting;
}

export function saveNew(database: Database, key: string, savedAt = SAVED_AT) {
  const saved = insertSavedJob(database, addPosting(database, key).id, savedAt);
  if (saved === undefined) {
    throw new Error("the posting was not saved");
  }
  return saved;
}

// Unlike changeSavedJobStatus, it writes no status event and leaves updated_at
// and closed_from alone.
export function setStatus(
  database: Database,
  savedJobId: number,
  status: string,
) {
  database
    .prepare("UPDATE saved_job SET status = ? WHERE id = ?")
    .run(status, savedJobId);
}

export function rowsOf(database: Database, table: string) {
  return database.prepare(`SELECT * FROM ${table}`).all();
}
