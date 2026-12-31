import type { Database } from "@job-finder/database/database-connection";
import { countEmailMessagesNotRead } from "@job-finder/database/email-message-queries";
import {
  findMailAccount,
  recordMailPoll,
  setMailAccountStatus,
} from "@job-finder/database/mail-account-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { TaskRow } from "@job-finder/database/task-queries";
import {
  AccessRevokedError,
  ALERT_LABEL,
  type GmailClient,
  POLL_MAIL_TASK_KIND,
} from "@job-finder/gmail-client/gmail-client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createPollMail } from "../poll-mail-handler.ts";
import { runTick } from "../tick.ts";
import {
  clientServing,
  connectAccount,
  count,
  fixture,
  lastPollNewMessages,
  LINKEDIN_SENDER,
  messageFrom,
  NOW,
  RECEIVED_AT,
  REFRESH_TOKEN,
  TOKEN_KEY,
} from "./message-state.ts";

const EARLIER = "2026-12-10T09:00:00.000Z";
const A_DAY_BEFORE_EARLIER = new Date("2026-12-09T09:00:00.000Z");
const OTHER_KEY_BYTE = 4;
const DAMAGED_TOKEN_BYTES = 5;
const ALERT = "linkedin-job-alert";
const SECOND_ALERT = "linkedin-job-alert-second";
const UNKNOWN = "unknown-sender";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function tick(client: GmailClient, tokenKey: Uint8Array = TOKEN_KEY) {
  return runTick(database, NOW, {
    [POLL_MAIL_TASK_KIND]: createPollMail({ client, tokenKey }),
  });
}

function pollMailWith(client: GmailClient) {
  return createPollMail({ client, tokenKey: TOKEN_KEY });
}

function onlyTask(): TaskRow {
  return database.prepare("SELECT * FROM task").get() as TaskRow;
}

function allMessages() {
  return database.prepare("SELECT * FROM email_message").all();
}

describe("the poll_mail handler", () => {
  describe("with each state of the account", () => {
    test("sets last_polled_at to the current time and lists everything the client holds by default when the client succeeds", async () => {
      connectAccount(database);
      const { client, listMessageIds } = clientServing({});

      await tick(client);

      expect(findMailAccount(database)).toMatchObject({
        status: "ok",
        last_polled_at: NOW.toISOString(),
      });
      expect(listMessageIds).toHaveBeenCalledExactlyOnceWith(
        REFRESH_TOKEN,
        ALERT_LABEL,
        undefined,
      );
      expect(onlyTask().status).toBe("done");
    });

    test("marks the account reauth_needed, leaves last_polled_at and ends the task done when access is revoked", async () => {
      const id = connectAccount(database);
      recordMailPoll(database, id, EARLIER, 0);
      const { client } = clientServing(
        {},
        { listingFailure: new AccessRevokedError() },
      );

      await tick(client);

      expect(findMailAccount(database)).toMatchObject({
        status: "reauth_needed",
        status_changed_at: NOW.toISOString(),
        last_polled_at: EARLIER,
      });
      expect(onlyTask()).toMatchObject({ status: "done", last_error: null });
    });

    test("calls the client zero times and ends the task done when there is no account", async () => {
      const { client, listMessageIds } = clientServing({});

      await tick(client);

      expect(listMessageIds).not.toHaveBeenCalled();
      expect(onlyTask().status).toBe("done");
    });

    test("calls the client zero times and ends the task done for an account that is reauth_needed", async () => {
      const id = connectAccount(database);
      setMailAccountStatus(database, id, "reauth_needed", EARLIER);
      const { client, listMessageIds } = clientServing({});

      await tick(client);

      expect(listMessageIds).not.toHaveBeenCalled();
      expect(findMailAccount(database)).toMatchObject({
        status: "reauth_needed",
        status_changed_at: EARLIER,
        last_polled_at: null,
      });
      expect(onlyTask().status).toBe("done");
    });

    test("throws any other error, so the task retries, and leaves the account unchanged", async () => {
      connectAccount(database);
      const before = findMailAccount(database);
      const { client } = clientServing(
        {},
        { listingFailure: new Error("Google is down") },
      );

      await tick(client);

      expect(findMailAccount(database)).toEqual(before);
      expect(onlyTask()).toMatchObject({
        status: "queued",
        last_error: "Google is down",
      });
    });

    test("treats a token that the key cannot open as revoked access: reauth_needed, the task done and no call to Google", async () => {
      connectAccount(database);
      const { client, listMessageIds } = clientServing({});

      await tick(client, new Uint8Array(TOKEN_KEY.length).fill(OTHER_KEY_BYTE));

      expect(listMessageIds).not.toHaveBeenCalled();
      expect(findMailAccount(database)).toMatchObject({
        status: "reauth_needed",
        status_changed_at: NOW.toISOString(),
        last_polled_at: null,
      });
      expect(onlyTask()).toMatchObject({ status: "done", last_error: null });
    });

    test("treats a damaged token blob the same way", async () => {
      connectAccount(database);
      database
        .prepare("UPDATE mail_account SET refresh_token_enc = ?")
        .run(new Uint8Array(DAMAGED_TOKEN_BYTES));
      const { client } = clientServing({});

      await tick(client);

      expect(findMailAccount(database)?.status).toBe("reauth_needed");
      expect(onlyTask()).toMatchObject({ status: "done", last_error: null });
    });
  });

  describe("when it lists the messages", () => {
    test("starts a day before the last check", async () => {
      const id = connectAccount(database);
      recordMailPoll(database, id, EARLIER, 0);
      const { client, listMessageIds } = clientServing({});

      await pollMailWith(client)(database, NOW);

      expect(listMessageIds).toHaveBeenCalledExactlyOnceWith(
        REFRESH_TOKEN,
        ALERT_LABEL,
        A_DAY_BEFORE_EARLIER,
      );
    });

    test("still starts before the gap when the owner reconnects after a long one", async () => {
      const id = connectAccount(database);
      recordMailPoll(database, id, EARLIER, 0);
      setMailAccountStatus(database, id, "reauth_needed", EARLIER);
      connectAccount(database, NOW.toISOString());
      const { client, listMessageIds } = clientServing({});

      await pollMailWith(client)(database, NOW);

      expect(listMessageIds).toHaveBeenCalledExactlyOnceWith(
        REFRESH_TOKEN,
        ALERT_LABEL,
        A_DAY_BEFORE_EARLIER,
      );
    });
  });

  describe("with messages", () => {
    beforeEach(() => {
      connectAccount(database);
    });

    test("stores a LinkedIn alert as parsed, with six postings and six sightings", async () => {
      const { client } = clientServing({ [ALERT]: fixture(`${ALERT}.eml`) });

      await pollMailWith(client)(database, NOW);

      expect(allMessages()).toMatchObject([
        {
          provider_message_id: ALERT,
          received_at: RECEIVED_AT,
          from_address: LINKEDIN_SENDER,
          subject: "Design Engineer, Design Systems at Northwind Labs",
          parse_status: "parsed",
          parser: "linkedin_alert",
          parse_error: null,
          created_at: NOW.toISOString(),
        },
      ]);
      expect(count(database, "posting")).toBe(6);
      expect(count(database, "sighting")).toBe(6);
      expect(lastPollNewMessages(database)).toBe(1);
    });

    test("is safe to run twice: the second run fetches nothing and changes nothing", async () => {
      const { client, getMessage } = clientServing({
        [ALERT]: fixture(`${ALERT}.eml`),
        [SECOND_ALERT]: fixture(`${SECOND_ALERT}.eml`),
      });
      const pollMail = pollMailWith(client);
      await pollMail(database, NOW);
      getMessage.mockClear();

      await pollMail(database, NOW);

      expect(getMessage).not.toHaveBeenCalled();
      expect(count(database, "email_message")).toBe(2);
      expect(count(database, "posting")).toBe(7);
      expect(count(database, "sighting")).toBe(8);
      expect(lastPollNewMessages(database)).toBe(0);
    });

    test("keeps the bytes Gmail returned", async () => {
      const raw = fixture(`${ALERT}.eml`);
      const { client } = clientServing({ one: raw });

      await pollMailWith(client)(database, NOW);

      const row = database.prepare("SELECT raw FROM email_message").get() as {
        raw: Uint8Array;
      };
      expect(Buffer.from(row.raw).equals(Buffer.from(raw))).toBe(true);
    });

    test("stores a message from a sender with no parser as ignored, with no posting", async () => {
      const { client } = clientServing({
        [UNKNOWN]: fixture(`${UNKNOWN}.eml`),
      });

      await pollMailWith(client)(database, NOW);

      expect(allMessages()).toMatchObject([
        {
          from_address: "alerts@example.test",
          parse_status: "ignored",
          parser: null,
          parse_error: null,
        },
      ]);
      expect(count(database, "posting")).toBe(0);
      expect(countEmailMessagesNotRead(database)).toBe(1);
    });

    test("stores a LinkedIn message with no job card as failed, with an error and no posting, and the task ends done", async () => {
      const { client } = clientServing({
        empty: messageFrom(LINKEDIN_SENDER, "<p>Nothing here</p>"),
      });

      await tick(client);

      expect(allMessages()).toMatchObject([
        {
          parse_status: "failed",
          parser: "linkedin_alert",
          parse_error: expect.stringContaining("no job card") as string,
        },
      ]);
      expect(count(database, "posting")).toBe(0);
      expect(onlyTask().status).toBe("done");
    });

    test("stores a LinkedIn message with no HTML part as failed", async () => {
      const plain = new TextEncoder().encode(
        `From: ${LINKEDIN_SENDER}\r\nSubject: Jobs\r\nDate: Tue, 08 Dec 2026 15:00:00 +0000\r\n\r\nText only\r\n`,
      );
      const { client } = clientServing({ plain });

      await pollMailWith(client)(database, NOW);

      expect(allMessages()).toMatchObject([
        { parse_status: "failed", parser: "linkedin_alert" },
      ]);
    });

    test("stores a message whose sender cannot be read as ignored, with an empty address", async () => {
      const { client } = clientServing({ odd: new Uint8Array() });

      await pollMailWith(client)(database, NOW);

      expect(allMessages()).toMatchObject([
        {
          from_address: "",
          subject: "",
          parse_status: "ignored",
          parser: null,
        },
      ]);
    });

    test("reads the second alert's repeat as one posting with two sightings", async () => {
      const { client } = clientServing({
        [ALERT]: fixture(`${ALERT}.eml`),
        [SECOND_ALERT]: fixture(`${SECOND_ALERT}.eml`),
      });

      await pollMailWith(client)(database, NOW);

      expect(count(database, "posting")).toBe(7);
      expect(count(database, "sighting")).toBe(8);
      expect(lastPollNewMessages(database)).toBe(2);
    });
  });

  describe("when a message cannot be fetched", () => {
    beforeEach(() => {
      connectAccount(database);
    });

    test("with an ordinary error on the second of two messages leaves the first stored and throws, and a second run stores only the second", async () => {
      const messages = {
        [ALERT]: fixture(`${ALERT}.eml`),
        [UNKNOWN]: fixture(`${UNKNOWN}.eml`),
      };
      const broken = clientServing(messages, {
        failing: { [UNKNOWN]: new Error("Google is down") },
      });

      await expect(pollMailWith(broken.client)(database, NOW)).rejects.toThrow(
        "1 of 2 new messages could not be fetched or stored. The first error: Google is down",
      );
      expect(count(database, "email_message")).toBe(1);
      expect(findMailAccount(database)?.last_polled_at).toBeNull();

      const working = clientServing(messages);
      await pollMailWith(working.client)(database, NOW);

      expect(working.getMessage).toHaveBeenCalledExactlyOnceWith(
        REFRESH_TOKEN,
        UNKNOWN,
      );
      expect(count(database, "email_message")).toBe(2);
      expect(lastPollNewMessages(database)).toBe(1);
    });

    test("one bad message does not block the messages listed after it, and the task still retries", async () => {
      const { client } = clientServing(
        {
          [UNKNOWN]: fixture(`${UNKNOWN}.eml`),
          [ALERT]: fixture(`${ALERT}.eml`),
        },
        { failing: { [UNKNOWN]: new Error("Bad gateway") } },
      );

      await tick(client);

      expect(allMessages()).toMatchObject([{ provider_message_id: ALERT }]);
      expect(count(database, "posting")).toBe(6);
      expect(onlyTask()).toMatchObject({
        status: "queued",
        last_error: expect.stringContaining("Bad gateway") as string,
      });
    });

    test("counts every failure and reports only the first one's message", async () => {
      const { client } = clientServing(
        { a: new Uint8Array(), b: new Uint8Array(), c: new Uint8Array() },
        { failing: { a: new Error("first"), c: new Error("last") } },
      );

      const outcome = pollMailWith(client)(database, NOW);

      await expect(outcome).rejects.toThrow(
        "2 of 3 new messages could not be fetched or stored. The first error: first",
      );
      expect(count(database, "email_message")).toBe(1);
    });

    test("marks the account reauth_needed, keeps the count and fetches no further message when getMessage is refused access", async () => {
      const { client, getMessage } = clientServing(
        { one: fixture(`${UNKNOWN}.eml`), two: fixture(`${ALERT}.eml`) },
        { failing: { one: new AccessRevokedError() } },
      );

      await pollMailWith(client)(database, NOW);

      expect(getMessage).toHaveBeenCalledTimes(1);
      expect(findMailAccount(database)).toMatchObject({
        status: "reauth_needed",
        last_polled_at: null,
        last_poll_new_messages: null,
      });
    });

    test("leaves no half-stored message when the store fails after the message row is written", async () => {
      database.exec(
        `CREATE TRIGGER refuse_sighting BEFORE INSERT ON sighting
           BEGIN SELECT RAISE(ABORT, 'The disk is full.'); END`,
      );
      const { client } = clientServing({ [ALERT]: fixture(`${ALERT}.eml`) });

      await expect(pollMailWith(client)(database, NOW)).rejects.toThrow(
        "The disk is full.",
      );

      expect(count(database, "email_message")).toBe(0);
      expect(count(database, "posting")).toBe(0);
      expect(count(database, "sighting")).toBe(0);
    });
  });

  describe("with a Built In alert", () => {
    test("stores one parsed message read by built_in_alert, with three postings and three sightings from that source", async () => {
      connectAccount(database);
      const { client } = clientServing({
        "built-in-job-alert": fixture("built-in-job-alert.eml"),
      });

      await pollMailWith(client)(database, NOW);

      expect(
        database
          .prepare(
            "SELECT from_address, parse_status, parser, parse_error FROM email_message",
          )
          .all(),
      ).toEqual([
        {
          from_address: "noreply@builtin.com",
          parse_status: "parsed",
          parser: "built_in_alert",
          parse_error: null,
        },
      ]);
      expect(count(database, "posting")).toBe(3);
      expect(database.prepare("SELECT source FROM sighting").all()).toEqual([
        { source: "built_in_alert" },
        { source: "built_in_alert" },
        { source: "built_in_alert" },
      ]);
    });
  });
});
