import type { Database } from "@job-finder/database/database-connection";
import { insertEmailMessage } from "@job-finder/database/email-message-queries";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import { saveMailAccount } from "@job-finder/database/mail-account-queries";
import {
  changeSavedJobStatus,
  insertSavedJob,
  type SavedJobStatus,
} from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import { afterEach, beforeEach } from "vitest";
import type { ParsedPosting } from "../alert-parser.ts";
import { recordParsedPostings } from "../record-parsed-postings.ts";

export const FIRST_TIME = "2026-12-01T15:00:00.000Z";
export const WITHIN_TIME = "2026-12-02T15:00:00.000Z";
export const IMPORTED_AT = "2026-11-20T12:00:00.000Z";
export const PAST_TIME = "2026-12-04T15:00:00.000Z";
export const LATER_TIME = "2026-12-08T15:00:00.000Z";
export const LATEST_TIME = "2026-12-12T15:00:00.000Z";
export const FIRST_LINK = "https://www.linkedin.com/jobs/view/9000000001/";
export const SECOND_LINK = "https://www.linkedin.com/jobs/view/9000000002/";
export const THIRD_LINK = "https://www.linkedin.com/jobs/view/9000000003/";
export const FOURTH_LINK = "https://www.linkedin.com/jobs/view/9000000004/";
// An alert whose new job gets its read at once, as these tests count.
export const PARSER = "built_in_alert";
export const KEY = canonicalKey("Harbor & Finch", "Product Engineer");

export let database: Database;
let messageCount = 0;

beforeEach(() => {
  database = openTestDatabase();
  messageCount = 0;
  saveMailAccount(database, {
    address: "owner@example.test",
    refreshTokenEnc: new Uint8Array([1]),
    labelFilter: "Job alerts",
    savedAt: FIRST_TIME,
  });
});

afterEach(() => {
  database.close();
});

export function entry(url = FIRST_LINK): ParsedPosting {
  return {
    title: "Product Engineer",
    company: "Harbor & Finch",
    location: "United States (Remote)",
    url,
  };
}

export function receive(receivedAt: string, postings: ParsedPosting[]): number {
  messageCount += 1;
  const emailMessageId = insertEmailMessage(database, {
    mailAccountId: 1,
    providerMessageId: `message-${String(messageCount)}`,
    receivedAt,
    fromAddress: "alerts@example.test",
    subject: "Jobs",
    raw: new Uint8Array(),
    parseStatus: "parsed",
    parser: PARSER,
    parseError: undefined,
    createdAt: receivedAt,
  }).id;
  recordParsedPostings(
    database,
    { emailMessageId, parserName: PARSER, receivedAt, postings },
    new Date(receivedAt),
  );
  return emailMessageId;
}

export function count(
  table: "posting" | "sighting" | "listing" | "task",
): number {
  const row = database
    .prepare(`SELECT count(*) AS row_count FROM ${table}`)
    .get() as { row_count: number };
  return row.row_count;
}

export function rowsOf(table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
}

export function moveTo(postingId: number, status: SavedJobStatus): void {
  const saved = insertSavedJob(database, postingId, FIRST_TIME);
  if (saved === undefined || status === "saved") {
    return;
  }
  changeSavedJobStatus(database, {
    savedJobId: saved.id,
    postingId,
    status,
    at: FIRST_TIME,
    recordedAt: FIRST_TIME,
  });
}

export function markRead(
  postingId: number,
  outcome: "pass" | "filtered",
): void {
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
    FIRST_TIME,
  );
  insertFilterVerdict(database, {
    postingId,
    profileVersionId: undefined,
    rule: "closed",
    outcome,
    reason: "A reason.",
    createdAt: FIRST_TIME,
  });
}

// As the import wrote a job: its whole history in one go, with one recorded_at.
export function importHistory(
  postingId: number,
  statuses: readonly string[],
): void {
  const last = statuses.at(-1) ?? "saved";
  const savedJobId = (
    database
      .prepare(
        `INSERT INTO saved_job (posting_id, status, closed_from, origin, saved_at, updated_at)
         VALUES (?, ?, ?, 'import', ?, ?) RETURNING id`,
      )
      .get(
        postingId,
        last,
        last === "dismissed" ? "saved" : null,
        FIRST_TIME,
        IMPORTED_AT,
      ) as { id: number }
  ).id;
  statuses.forEach((status, index) => {
    database
      .prepare(
        `INSERT INTO status_event (saved_job_id, from_status, to_status, at, recorded_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        savedJobId,
        statuses[index - 1] ?? null,
        status,
        FIRST_TIME,
        IMPORTED_AT,
      );
  });
}

export function changeInApplication(
  postingId: number,
  status: SavedJobStatus,
  at: string,
): void {
  const saved = database
    .prepare("SELECT id FROM saved_job WHERE posting_id = ?")
    .get(postingId) as { id: number };
  changeSavedJobStatus(database, {
    savedJobId: saved.id,
    postingId,
    status,
    at,
    recordedAt: at,
  });
}
