import type { AlertParser } from "@job-finder/gmail-client/alert-parser";
import { describe, expect, test } from "vitest";
import { readMessage } from "../read-message.ts";

const ERROR_LIMIT = 500;
const LONG_ERROR_LENGTH = 800;

function message(): Uint8Array {
  return new TextEncoder().encode(
    [
      "From: Alerts <alerts@example.test>",
      "Subject: Jobs",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<p>Hello</p>",
      "",
    ].join("\r\n"),
  );
}

function parserThatThrows(thrown: unknown): AlertParser {
  return {
    name: "example",
    senderAddress: "alerts@example.test",
    parse: () => {
      throw thrown;
    },
  };
}

describe("readMessage", () => {
  test("cuts the error of a parser that throws to 500 characters", async () => {
    const reading = await readMessage(message(), [
      parserThatThrows(new Error("x".repeat(LONG_ERROR_LENGTH))),
    ]);

    expect(reading.parseStatus).toBe("failed");
    expect(reading.parser).toBe("example");
    expect(reading.parseError).toHaveLength(ERROR_LIMIT);
    expect(reading.postings).toEqual([]);
  });

  test("keeps the text of a thrown value that is not an Error", async () => {
    const reading = await readMessage(message(), [
      parserThatThrows("plain text"),
    ]);

    expect(reading.parseError).toBe("plain text");
  });

  test("chooses a parser only when its sender address equals the message's exactly", async () => {
    const reading = await readMessage(message(), [
      { ...parserThatThrows("no"), senderAddress: "other@example.test" },
    ]);

    expect(reading).toMatchObject({
      fromAddress: "alerts@example.test",
      subject: "Jobs",
      parseStatus: "ignored",
      parser: undefined,
    });
  });
});
