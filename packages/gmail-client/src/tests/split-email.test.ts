import { describe, expect, test } from "vitest";
import { splitEmail } from "../split-email.ts";
import { readAlertEmail } from "./alert-emails.ts";

function textOf(source: string): Uint8Array {
  return new TextEncoder().encode(source);
}

describe("splitEmail", () => {
  test("gives the address, the subject and the HTML part of a LinkedIn alert", async () => {
    const email = await splitEmail(readAlertEmail("linkedin-job-alert.eml"));

    expect(email.fromAddress).toBe("jobalerts-noreply@linkedin.com");
    expect(email.subject).toBe(
      "Design Engineer, Design Systems at Northwind Labs",
    );
    expect(email.html).toContain("data-test-id");
  });

  test("gives the address and no HTML part for a plain-text message", async () => {
    const email = await splitEmail(readAlertEmail("unknown-sender.eml"));

    expect(email.fromAddress).toBe("alerts@example.test");
    expect(email.html).toBeUndefined();
  });

  test("lower-cases the address", async () => {
    const email = await splitEmail(
      textOf(
        "From: Alerts <Alerts@Example.TEST>\r\nSubject: Hi\r\n\r\nBody\r\n",
      ),
    );

    expect(email.fromAddress).toBe("alerts@example.test");
  });

  test("gives no address for a message with no From header", async () => {
    const email = await splitEmail(textOf("Subject: Hi\r\n\r\nBody\r\n"));

    expect(email.fromAddress).toBeUndefined();
  });

  test("gives no subject for a message with none", async () => {
    const email = await splitEmail(
      textOf("From: a@example.test\r\n\r\nBody\r\n"),
    );

    expect(email.subject).toBeUndefined();
  });

  test("gives no address for an address group", async () => {
    const email = await splitEmail(
      textOf("From: Team: a@example.test, b@example.test;\r\n\r\nBody\r\n"),
    );

    expect(email.fromAddress).toBeUndefined();
  });
});
