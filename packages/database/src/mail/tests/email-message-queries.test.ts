import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  countEmailMessagesNotRead,
  hasEmailMessage,
  insertEmailMessage,
  type NewEmailMessage,
} from "../email-message-queries.ts";
import { saveMailAccount } from "../mail-account-queries.ts";

const RECEIVED_AT = "2026-12-10T08:00:00.000Z";
const CREATED_AT = "2026-12-10T09:00:00.000Z";

let database: Database;
let mailAccountId: number;

beforeEach(() => {
  database = openTestDatabase();
  mailAccountId = saveMailAccount(database, {
    address: "owner@example.test",
    refreshTokenEnc: new Uint8Array([1]),
    labelFilter: "Job alerts",
    savedAt: CREATED_AT,
  }).id;
});

afterEach(() => {
  database.close();
});

function newMessage(overrides: Partial<NewEmailMessage> = {}): NewEmailMessage {
  return {
    mailAccountId,
    providerMessageId: "message-one",
    receivedAt: RECEIVED_AT,
    fromAddress: "alerts@example.test",
    subject: "Three new jobs",
    raw: new Uint8Array([1, 2, 3]),
    parseStatus: "parsed",
    parser: "linkedin_alert",
    parseError: undefined,
    createdAt: CREATED_AT,
    ...overrides,
  };
}

describe("insertEmailMessage", () => {
  test("stores every column and returns the row", () => {
    const row = insertEmailMessage(database, newMessage());

    expect({ ...row, raw: [...row.raw] }).toEqual({
      id: 1,
      mail_account_id: mailAccountId,
      provider_message_id: "message-one",
      received_at: RECEIVED_AT,
      from_address: "alerts@example.test",
      subject: "Three new jobs",
      raw: [1, 2, 3],
      parse_status: "parsed",
      parser: "linkedin_alert",
      parse_error: null,
      created_at: CREATED_AT,
    });
  });

  test("stores NULL for no parser and no error, and keeps a failure's error", () => {
    const row = insertEmailMessage(
      database,
      newMessage({
        parseStatus: "failed",
        parser: undefined,
        parseError: "It broke.",
      }),
    );

    expect(row).toMatchObject({
      parse_status: "failed",
      parser: null,
      parse_error: "It broke.",
    });
  });

  test("throws when the provider's id is stored already", () => {
    insertEmailMessage(database, newMessage());

    expect(() => insertEmailMessage(database, newMessage())).toThrow(
      /UNIQUE constraint failed: email_message.provider_message_id/,
    );
  });

  test("throws for a parse status that is not parsed, ignored or failed", () => {
    expect(() =>
      insertEmailMessage(
        database,
        newMessage({ parseStatus: "pending" as "parsed" }),
      ),
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("hasEmailMessage", () => {
  test("is true for a stored id and false for any other", () => {
    insertEmailMessage(database, newMessage());

    expect(hasEmailMessage(database, "message-one")).toBe(true);
    expect(hasEmailMessage(database, "message-two")).toBe(false);
  });
});

describe("countEmailMessagesNotRead", () => {
  test("counts the ignored and failed messages and not the parsed ones", () => {
    insertEmailMessage(database, newMessage({ providerMessageId: "a" }));
    insertEmailMessage(
      database,
      newMessage({
        providerMessageId: "b",
        parseStatus: "ignored",
        parser: undefined,
      }),
    );
    insertEmailMessage(
      database,
      newMessage({
        providerMessageId: "c",
        parseStatus: "failed",
        parseError: "No card.",
      }),
    );

    expect(countEmailMessagesNotRead(database)).toBe(2);
  });

  test("is 0 with no messages", () => {
    expect(countEmailMessagesNotRead(database)).toBe(0);
  });
});
