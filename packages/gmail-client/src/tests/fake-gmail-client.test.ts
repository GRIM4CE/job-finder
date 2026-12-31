import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createFakeGmailClient,
  FAKE_AUTHORIZATION_CODE,
  FAKE_GMAIL_ADDRESS,
  FAKE_REFRESH_TOKEN,
} from "../fake-gmail-client.ts";
import { AccessRevokedError } from "../gmail-client.ts";

const SITE_ORIGIN = "https://job-finder.example.test";
const LABEL_NAME = "Job alerts";
const DATE_LINE = "Date: Tue, 08 Dec 2026 15:00:00 +0000";

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "fake-messages-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function clientFor(messagesPath: string | undefined) {
  return createFakeGmailClient({ GMAIL_FAKE_MESSAGES_PATH: messagesPath });
}

function writeMessage(name: string, text: string): void {
  writeFileSync(path.join(folder, name), text);
}

describe("the fake client's sign-in", () => {
  const client = createFakeGmailClient({ APP_ORIGIN: SITE_ORIGIN });

  test("exchanges the fake code for the fake token and address", async () => {
    await expect(client.exchangeCode(FAKE_AUTHORIZATION_CODE)).resolves.toEqual(
      { refreshToken: FAKE_REFRESH_TOKEN, address: FAKE_GMAIL_ADDRESS },
    );
  });

  test("rejects any other code", async () => {
    await expect(client.exchangeCode("another-code")).rejects.toThrow();
  });

  test("sends the owner straight to the callback with the code and the state", () => {
    expect(client.consentAddress("a-state")).toBe(
      `${SITE_ORIGIN}/oauth/google/callback?code=fake-code&state=a-state`,
    );
  });
});

describe("the fake client's messages", () => {
  test("lists the ids of the .eml files in the folder, sorted, and no other file or folder", async () => {
    writeMessage("b-second.eml", `${DATE_LINE}\r\n\r\n`);
    writeMessage("a-first.eml", `${DATE_LINE}\r\n\r\n`);
    writeMessage("notes.txt", "not a message");
    mkdirSync(path.join(folder, "inner.eml"));

    const ids = await clientFor(folder).listMessageIds(
      FAKE_REFRESH_TOKEN,
      LABEL_NAME,
    );

    expect(ids).toEqual(["a-first", "b-second"]);
  });

  test("lists no message when the variable is unset or empty or the folder is missing", async () => {
    for (const messagesPath of [undefined, "", path.join(folder, "missing")]) {
      await expect(
        clientFor(messagesPath).listMessageIds(FAKE_REFRESH_TOKEN, LABEL_NAME),
      ).resolves.toEqual([]);
    }
  });

  test("lists every message whatever time it is asked from", async () => {
    writeMessage("one.eml", `${DATE_LINE}\r\n\r\n`);

    const ids = await clientFor(folder).listMessageIds(
      FAKE_REFRESH_TOKEN,
      LABEL_NAME,
      new Date("2030-01-01T00:00:00.000Z"),
    );

    expect(ids).toEqual(["one"]);
  });

  test("serves a file's bytes, and the time of its Date header as the time received", async () => {
    const text = `From: a@example.test\r\n${DATE_LINE}\r\n\r\nBody\r\n`;
    writeMessage("one.eml", text);

    const message = await clientFor(folder).getMessage(
      FAKE_REFRESH_TOKEN,
      "one",
    );

    expect(message.receivedAt).toBe("2026-12-08T15:00:00.000Z");
    expect(Buffer.from(message.raw).toString()).toBe(text);
  });

  test("reads a Date header folded over two lines, and ignores a Date line in the body", async () => {
    writeMessage(
      "folded.eml",
      "Date: Tue, 08 Dec 2026\r\n 15:00:00 +0000\r\n\r\nDate: not a date\r\n",
    );

    const message = await clientFor(folder).getMessage(
      FAKE_REFRESH_TOKEN,
      "folded",
    );

    expect(message.receivedAt).toBe("2026-12-08T15:00:00.000Z");
  });

  test("throws an ordinary error for an id with no file and for a file with no readable Date header", async () => {
    writeMessage("no-date.eml", "From: a@example.test\r\n\r\nHello.\r\n");
    writeMessage("bad-date.eml", "Date: yesterday-ish\r\n\r\n");
    const client = clientFor(folder);

    for (const id of ["missing", "no-date", "bad-date"]) {
      const failure = client.getMessage(FAKE_REFRESH_TOKEN, id);
      await expect(failure).rejects.toBeInstanceOf(Error);
      await expect(failure).rejects.not.toBeInstanceOf(AccessRevokedError);
    }
  });
});

describe("the fake client's refusal", () => {
  test("throws AccessRevokedError from both operations when GMAIL_FAKE_ACCESS is revoked", async () => {
    writeMessage("one.eml", `${DATE_LINE}\r\n\r\n`);
    const client = createFakeGmailClient({
      GMAIL_FAKE_ACCESS: "revoked",
      GMAIL_FAKE_MESSAGES_PATH: folder,
    });

    await expect(
      client.listMessageIds(FAKE_REFRESH_TOKEN, LABEL_NAME),
    ).rejects.toBeInstanceOf(AccessRevokedError);
    await expect(
      client.getMessage(FAKE_REFRESH_TOKEN, "one"),
    ).rejects.toBeInstanceOf(AccessRevokedError);
  });

  test("throws AccessRevokedError for any refresh token but the fake one", async () => {
    writeMessage("one.eml", `${DATE_LINE}\r\n\r\n`);
    const client = clientFor(folder);

    await expect(
      client.listMessageIds("another-token", LABEL_NAME),
    ).rejects.toBeInstanceOf(AccessRevokedError);
    await expect(
      client.getMessage("another-token", "one"),
    ).rejects.toBeInstanceOf(AccessRevokedError);
  });
});
