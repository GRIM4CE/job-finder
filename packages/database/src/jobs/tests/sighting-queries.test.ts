import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertEmailMessage } from "../../mail/email-message-queries.ts";
import { saveMailAccount } from "../../mail/mail-account-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertPosting } from "../posting-queries.ts";
import {
  findFirstSightingSource,
  insertSighting,
  type NewSighting,
} from "../sighting-queries.ts";

const SEEN_AT = "2026-12-10T08:00:00.000Z";

let database: Database;
let postingId: number;
let emailMessageId: number;

function addMessage(providerMessageId: string): number {
  return insertEmailMessage(database, {
    mailAccountId: 1,
    providerMessageId,
    receivedAt: SEEN_AT,
    fromAddress: "alerts@example.test",
    subject: "A job",
    raw: new Uint8Array(),
    parseStatus: "parsed",
    parser: "linkedin_alert",
    parseError: undefined,
    createdAt: SEEN_AT,
  }).id;
}

beforeEach(() => {
  database = openTestDatabase();
  saveMailAccount(database, {
    address: "owner@example.test",
    refreshTokenEnc: new Uint8Array([1]),
    labelFilter: "Job alerts",
    savedAt: SEEN_AT,
  });
  postingId = insertPosting(database, {
    canonicalKey: "a|b",
    title: "B",
    company: "A",
    location: undefined,
    url: undefined,
    firstSeenAt: SEEN_AT,
    lastSeenAt: SEEN_AT,
  }).id;
  emailMessageId = addMessage("message-one");
});

afterEach(() => {
  database.close();
});

function newSighting(overrides: Partial<NewSighting> = {}): NewSighting {
  return {
    postingId,
    emailMessageId,
    source: "linkedin_alert",
    sourceUrl: "https://www.linkedin.com/jobs/view/9000000001/",
    location: "United States (Remote)",
    seenAt: SEEN_AT,
    ...overrides,
  };
}

describe("insertSighting", () => {
  test("stores every column and returns the row", () => {
    const row = insertSighting(database, newSighting());

    expect(row).toEqual({
      id: 1,
      posting_id: postingId,
      email_message_id: emailMessageId,
      source: "linkedin_alert",
      source_url: "https://www.linkedin.com/jobs/view/9000000001/",
      location: "United States (Remote)",
      seen_at: SEEN_AT,
    });
  });

  test("stores NULL for no url and no location", () => {
    const row = insertSighting(
      database,
      newSighting({ sourceUrl: undefined, location: undefined }),
    );

    expect(row).toMatchObject({ source_url: null, location: null });
  });

  test("inserts nothing when the posting and message have a row, and returns that row", () => {
    const first = insertSighting(database, newSighting());

    const second = insertSighting(
      database,
      newSighting({
        location: "Elsewhere",
        seenAt: "2026-12-11T00:00:00.000Z",
      }),
    );

    expect(second).toEqual(first);
    expect(
      database.prepare("SELECT count(*) AS n FROM sighting").get(),
    ).toEqual({ n: 1 });
  });

  test("adds a row for the same posting in another message", () => {
    insertSighting(database, newSighting());

    const other = insertSighting(
      database,
      newSighting({ emailMessageId: addMessage("message-two") }),
    );

    expect(other.id).toBe(2);
  });
});

describe("findFirstSightingSource", () => {
  test("gives the source of the sighting seen first, though it was stored after a later one", () => {
    insertSighting(
      database,
      newSighting({ seenAt: "2026-12-10T09:00:00.000Z" }),
    );
    insertSighting(
      database,
      newSighting({
        emailMessageId: addMessage("message-two"),
        source: "built_in_alert",
      }),
    );

    expect(findFirstSightingSource(database, postingId)).toBe("built_in_alert");
  });

  test("gives none for a posting with no sighting", () => {
    expect(findFirstSightingSource(database, postingId)).toBeUndefined();
  });
});
