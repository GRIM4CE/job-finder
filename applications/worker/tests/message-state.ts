import { readFileSync } from "node:fs";
import path from "node:path";
import type { Database } from "@job-finder/database/database-connection";
import {
  findMailAccount,
  saveMailAccount,
} from "@job-finder/database/mail-account-queries";
import { ALERT_LABEL } from "@job-finder/gmail-client/gmail-client";
import type { GmailClient } from "@job-finder/gmail-client/gmail-client";
import { encryptToken } from "@job-finder/gmail-client/token-encryption";
import { vi } from "vitest";

const TOKEN_KEY_BYTES = 32;
const TOKEN_KEY_BYTE = 3;
export const TOKEN_KEY = new Uint8Array(TOKEN_KEY_BYTES).fill(TOKEN_KEY_BYTE);
export const REFRESH_TOKEN = "a-refresh-token";
export const NOW = new Date("2026-12-10T12:00:00.000Z");
export const RECEIVED_AT = "2026-12-08T15:00:00.000Z";
export const LINKEDIN_SENDER = "jobalerts-noreply@linkedin.com";

const FIXTURE_FOLDER = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "packages",
  "gmail-client",
  "test-fixtures",
  "alert-emails",
);

export function fixture(fileName: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(FIXTURE_FOLDER, fileName)));
}

export function messageFrom(sender: string, html: string): Uint8Array {
  return new TextEncoder().encode(
    [
      `From: Alerts <${sender}>`,
      "Subject: Jobs",
      "Date: Tue, 08 Dec 2026 15:00:00 +0000",
      "Content-Type: text/html; charset=utf-8",
      "",
      html,
      "",
    ].join("\r\n"),
  );
}

export function connectAccount(
  database: Database,
  savedAt: string = RECEIVED_AT,
): number {
  return saveMailAccount(database, {
    address: "owner@example.test",
    refreshTokenEnc: encryptToken(REFRESH_TOKEN, TOKEN_KEY),
    labelFilter: ALERT_LABEL,
    savedAt,
  }).id;
}

type ServingOptions = {
  // A message id to the error its getMessage rejects with.
  readonly failing?: Record<string, Error>;
  readonly listingFailure?: Error;
};

export function clientServing(
  messages: Record<string, Uint8Array>,
  { failing = {}, listingFailure }: ServingOptions = {},
) {
  const listMessageIds = vi.fn<GmailClient["listMessageIds"]>(() =>
    listingFailure === undefined
      ? Promise.resolve(Object.keys(messages))
      : Promise.reject(listingFailure),
  );
  const getMessage = vi.fn((_refreshToken: string, messageId: string) => {
    const failure = failing[messageId];
    const raw = messages[messageId];
    if (failure !== undefined || raw === undefined) {
      return Promise.reject(failure ?? new Error("No such message."));
    }
    return Promise.resolve({ raw, receivedAt: RECEIVED_AT });
  });
  const client: GmailClient = {
    consentAddress: () => "",
    exchangeCode: () => Promise.reject(new Error("not used")),
    listMessageIds,
    getMessage,
  };
  return { client, listMessageIds, getMessage };
}

export function count(database: Database, table: string): number {
  const row = database
    .prepare(`SELECT count(*) AS row_count FROM ${table}`)
    .get() as { row_count: number };
  return row.row_count;
}

export function lastPollNewMessages(
  database: Database,
): number | null | undefined {
  return findMailAccount(database)?.last_poll_new_messages;
}
