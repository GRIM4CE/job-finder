import type { Database } from "@job-finder/database/database-connection";
import { insertEmailMessage } from "@job-finder/database/email-message-queries";
import { saveMailAccount } from "@job-finder/database/mail-account-queries";
import { findLatestPostingByCanonicalKey } from "@job-finder/database/reposted-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ParsedPosting } from "../alert-parser.ts";
import { recordParsedPostings } from "../record-parsed-postings.ts";

const FIRST_TIME = "2026-12-08T15:00:00.000Z";
const LATER_TIME = "2026-12-09T15:00:00.000Z";
const EARLIER_TIME = "2026-12-07T15:00:00.000Z";
const PARSER = "linkedin_alert";
const BUILT_IN = "built_in_alert";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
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

function storeMessage(providerMessageId: string, receivedAt: string): number {
  return insertEmailMessage(database, {
    mailAccountId: 1,
    providerMessageId,
    receivedAt,
    fromAddress: "alerts@example.test",
    subject: "Jobs",
    raw: new Uint8Array(),
    parseStatus: "parsed",
    parser: PARSER,
    parseError: undefined,
    createdAt: receivedAt,
  }).id;
}

function aPosting(overrides: Partial<ParsedPosting> = {}): ParsedPosting {
  return {
    title: "Product Engineer",
    company: "Harbor & Finch",
    location: "United States (Remote)",
    url: "https://www.linkedin.com/jobs/view/9000000002/",
    ...overrides,
  };
}

function count(table: "posting" | "sighting" | "listing" | "task"): number {
  const row = database
    .prepare(`SELECT count(*) AS row_count FROM ${table}`)
    .get() as { row_count: number };
  return row.row_count;
}

function record(
  emailMessageId: number,
  receivedAt: string,
  postings: ParsedPosting[],
  { now, parserName = PARSER }: { now?: Date; parserName?: string } = {},
): void {
  recordParsedPostings(
    database,
    { emailMessageId, parserName, receivedAt, postings },
    now,
  );
}

function tasks() {
  return database
    .prepare("SELECT kind, payload, status, run_after FROM task ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}

const LOOKUP = {
  kind: "find_on_company_boards",
  payload: "{}",
  status: "queued",
};

// A second job, which the first message of a pair has not named.
const OTHER_JOB = { title: "Design Engineer", company: "Northwind Labs" };

describe("recordParsedPostings", () => {
  test("inserts one posting and one sighting for a new key, and none again for the same message", () => {
    const messageId = storeMessage("one", FIRST_TIME);

    record(messageId, FIRST_TIME, [aPosting()]);
    record(messageId, FIRST_TIME, [aPosting()]);

    expect(count("posting")).toBe(1);
    expect(count("sighting")).toBe(1);
    expect(
      findLatestPostingByCanonicalKey(
        database,
        canonicalKey("Harbor & Finch", "Product Engineer"),
      ),
    ).toMatchObject({
      title: "Product Engineer",
      company: "Harbor & Finch",
      location: "United States (Remote)",
      url: "https://www.linkedin.com/jobs/view/9000000002/",
      first_seen_at: FIRST_TIME,
      last_seen_at: FIRST_TIME,
    });
    expect(database.prepare("SELECT * FROM sighting").get()).toMatchObject({
      email_message_id: messageId,
      source: PARSER,
      source_url: "https://www.linkedin.com/jobs/view/9000000002/",
      location: "United States (Remote)",
      seen_at: FIRST_TIME,
    });
  });

  test("stores a posting with no location as NULL", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [
      aPosting({ location: undefined }),
    ]);

    expect(database.prepare("SELECT location FROM posting").get()).toEqual({
      location: null,
    });
    expect(database.prepare("SELECT location FROM sighting").get()).toEqual({
      location: null,
    });
  });

  test("for a key that exists, from a later message, adds a sighting, keeps the first details and moves last_seen_at", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [aPosting()]);

    record(storeMessage("two", LATER_TIME), LATER_TIME, [
      aPosting({
        title: "PRODUCT ENGINEER",
        location: "Elsewhere",
        url: "https://www.linkedin.com/jobs/view/9000000099/",
      }),
    ]);

    expect(count("posting")).toBe(1);
    expect(count("sighting")).toBe(2);
    expect(database.prepare("SELECT * FROM posting").get()).toMatchObject({
      title: "Product Engineer",
      location: "United States (Remote)",
      url: "https://www.linkedin.com/jobs/view/9000000002/",
      first_seen_at: FIRST_TIME,
      last_seen_at: LATER_TIME,
    });
  });

  test("for a key that exists, from a message received earlier, moves first_seen_at to the earlier time", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [aPosting()]);

    record(storeMessage("two", EARLIER_TIME), EARLIER_TIME, [aPosting()]);

    expect(database.prepare("SELECT * FROM posting").get()).toMatchObject({
      first_seen_at: EARLIER_TIME,
      last_seen_at: FIRST_TIME,
    });
  });

  test("gives one posting and one sighting for two entries of one message with the same key", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [
      aPosting(),
      aPosting({ url: "https://www.linkedin.com/jobs/view/9000000003/" }),
    ]);

    expect(count("posting")).toBe(1);
    expect(count("sighting")).toBe(1);
  });

  test("for a new posting inserts a waiting listing and one read_listing task due at once", () => {
    const now = new Date("2026-12-08T15:05:00.000Z");

    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [aPosting()], {
      now,
      parserName: BUILT_IN,
    });

    expect(database.prepare("SELECT * FROM listing").all()).toMatchObject([
      {
        posting_id: 1,
        read_status: "waiting",
        attempts: 0,
        created_at: now.toISOString(),
      },
    ]);
    expect(database.prepare("SELECT * FROM task").all()).toMatchObject([
      {
        kind: "read_listing",
        payload: '{"postingId":1}',
        status: "queued",
        run_after: now.toISOString(),
      },
    ]);
  });

  test("for a key that exists adds no listing and no task, and for two entries with one key adds one of each", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [
      aPosting(),
      aPosting({ url: "https://www.linkedin.com/jobs/view/9000000003/" }),
    ]);
    expect(count("listing")).toBe(1);
    expect(count("task")).toBe(1);

    record(storeMessage("two", LATER_TIME), LATER_TIME, [aPosting()]);

    expect(count("listing")).toBe(1);
    expect(count("task")).toBe(1);
  });

  test("gives each of several new postings its own listing and task", () => {
    record(
      storeMessage("one", FIRST_TIME),
      FIRST_TIME,
      [aPosting(), aPosting(OTHER_JOB)],
      { parserName: BUILT_IN },
    );

    expect(count("listing")).toBe(2);
    expect(
      database.prepare("SELECT payload FROM task ORDER BY id").all(),
    ).toEqual([{ payload: '{"postingId":1}' }, { payload: '{"postingId":2}' }]);
  });
});

describe("recordParsedPostings, a new posting of a LinkedIn alert", () => {
  const now = new Date("2026-12-08T15:05:00.000Z");

  test("queues one look-up due at once and no read for two of them", () => {
    record(
      storeMessage("one", FIRST_TIME),
      FIRST_TIME,
      [aPosting(), aPosting(OTHER_JOB)],
      { now },
    );

    expect(count("listing")).toBe(2);
    expect(tasks()).toEqual([{ ...LOOKUP, run_after: now.toISOString() }]);
  });

  test("queues nothing for the same job of a later message", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [aPosting()], { now });
    database.prepare("UPDATE task SET status = 'done'").run();

    record(storeMessage("two", LATER_TIME), LATER_TIME, [aPosting()]);

    expect(tasks()).toMatchObject([{ status: "done" }]);
  });

  test("lets a queued look-up stand for a new one", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [aPosting()], { now });

    record(storeMessage("two", LATER_TIME), LATER_TIME, [aPosting(OTHER_JOB)]);

    expect(tasks()).toEqual([{ ...LOOKUP, run_after: now.toISOString() }]);
  });

  test("queues another beside a running look-up", () => {
    record(storeMessage("one", FIRST_TIME), FIRST_TIME, [aPosting()], { now });
    database.prepare("UPDATE task SET status = 'running'").run();

    record(storeMessage("two", LATER_TIME), LATER_TIME, [aPosting(OTHER_JOB)]);

    expect(tasks()).toMatchObject([
      { kind: LOOKUP.kind, status: "running" },
      LOOKUP,
    ]);
  });
});
