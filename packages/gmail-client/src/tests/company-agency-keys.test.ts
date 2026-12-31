import {
  IS_AGENCY_SQL,
  setCompanyAgency,
} from "@job-finder/database/agency-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertEmailMessage } from "@job-finder/database/email-message-queries";
import { saveMailAccount } from "@job-finder/database/mail-account-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ParsedPosting } from "../alert-parser.ts";
import { parseBuiltInAlert } from "../built-in-alert.ts";
import { parseLinkedinAlert } from "../linkedin-alert.ts";
import { recordParsedPostings } from "../record-parsed-postings.ts";
import { htmlOf } from "./alert-emails.ts";

const RECEIVED_AT = "2026-12-08T15:00:00.000Z";
const CHOSEN_AT = "2026-12-09T15:00:00.000Z";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  saveMailAccount(database, {
    address: "owner@example.test",
    refreshTokenEnc: new Uint8Array([1]),
    labelFilter: "Job alerts",
    savedAt: RECEIVED_AT,
  });
});

afterEach(() => {
  database.close();
});

function record(parserName: string, postings: ParsedPosting[]): void {
  const message = insertEmailMessage(database, {
    mailAccountId: 1,
    providerMessageId: parserName,
    receivedAt: RECEIVED_AT,
    fromAddress: "alerts@example.test",
    subject: "Jobs",
    raw: new Uint8Array(),
    parseStatus: "parsed",
    parser: parserName,
    parseError: undefined,
    createdAt: RECEIVED_AT,
  });
  recordParsedPostings(database, {
    emailMessageId: message.id,
    parserName,
    receivedAt: RECEIVED_AT,
    postings,
  });
}

function companyKeys(): Record<string, string> {
  const rows = database
    .prepare("SELECT company, company_key FROM posting")
    .all() as { company: string; company_key: string }[];
  return Object.fromEntries(rows.map((row) => [row.company, row.company_key]));
}

function marked(): string[] {
  const rows = database
    .prepare(`SELECT company, ${IS_AGENCY_SQL} AS is_agency FROM posting`)
    .all() as { company: string; is_agency: number }[];
  return rows
    .filter((row) => row.is_agency === 1)
    .map((row) => row.company)
    .toSorted();
}

describe("a choice for a company the parsers named", () => {
  test("covers a later job of the company however its name is written", async () => {
    record(
      "linkedin_alert",
      parseLinkedinAlert(await htmlOf("linkedin-job-alert.eml")),
    );
    record(
      "built_in_alert",
      parseBuiltInAlert(await htmlOf("built-in-job-alert.eml")),
    );
    record("linkedin_alert_late", [
      {
        title: "Platform Engineer",
        company: "HARBOR  &  FINCH.",
        location: "United States (Remote)",
        url: "https://www.linkedin.com/jobs/view/9000000099/",
      },
    ]);
    const keys = companyKeys();
    expect(keys["Harbor & Finch"]).toBe("harbor finch");
    expect(keys["HARBOR  &  FINCH."]).toBe("harbor finch");
    expect(Object.values(keys).every((key) => key !== "")).toBe(true);
    const postingId = database
      .prepare("SELECT id FROM posting WHERE company = ?")
      .get("Harbor & Finch") as { id: number };

    setCompanyAgency(database, {
      postingId: postingId.id,
      isAgency: true,
      now: CHOSEN_AT,
    });

    expect(marked()).toEqual(["HARBOR  &  FINCH.", "Harbor & Finch"]);
  });
});
