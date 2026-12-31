import { describe, expect, test } from "vitest";
import { chooseGmailClient } from "../choose-gmail-client.ts";
import { FAKE_REFRESH_TOKEN } from "../fake-gmail-client.ts";

const SITE_ORIGIN = "https://job-finder.example.test";

describe("chooseGmailClient", () => {
  test("says the client is fake for GMAIL_CLIENT=fake", () => {
    expect(chooseGmailClient({ GMAIL_CLIENT: "fake" }).isFake).toBe(true);
  });

  test("says the client is not fake when GMAIL_CLIENT is unset, empty or real", () => {
    expect(chooseGmailClient({}).isFake).toBe(false);
    expect(chooseGmailClient({ GMAIL_CLIENT: "" }).isFake).toBe(false);
    expect(chooseGmailClient({ GMAIL_CLIENT: "real" }).isFake).toBe(false);
  });

  test("throws for any other value, naming the variable", () => {
    expect(() => chooseGmailClient({ GMAIL_CLIENT: "mock" })).toThrow(
      /GMAIL_CLIENT/,
    );
  });

  test("chooses without APP_ORIGIN, as the worker has none", () => {
    expect(() => chooseGmailClient({ GMAIL_CLIENT: "fake" })).not.toThrow();
    expect(() => chooseGmailClient({})).not.toThrow();
  });

  test("returns a client that answers like the fake one for the fake choice", async () => {
    const { client } = chooseGmailClient({
      GMAIL_CLIENT: "fake",
      APP_ORIGIN: SITE_ORIGIN,
    });

    expect(client.consentAddress("a-state")).toBe(
      `${SITE_ORIGIN}/oauth/google/callback?code=fake-code&state=a-state`,
    );
    await expect(client.exchangeCode("fake-code")).resolves.toMatchObject({
      refreshToken: FAKE_REFRESH_TOKEN,
    });
  });

  test("returns a client that sends the owner to Google for the real choice", () => {
    const { client } = chooseGmailClient({
      GOOGLE_CLIENT_ID: "a-client-id",
      APP_ORIGIN: SITE_ORIGIN,
    });

    expect(new URL(client.consentAddress("a-state")).host).toBe(
      "accounts.google.com",
    );
  });
});
