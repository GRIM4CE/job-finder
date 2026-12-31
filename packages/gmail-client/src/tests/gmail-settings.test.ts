import { describe, expect, test } from "vitest";
import { readGmailSettings, validateGmailSettings } from "../gmail-settings.ts";

const KEY_BYTE = 7;
const KEY_BYTES = 32;
const VALID_KEY = Buffer.alloc(KEY_BYTES, KEY_BYTE).toString("base64");
const SHORT_KEY = Buffer.alloc(KEY_BYTES - 1, KEY_BYTE).toString("base64");

const REAL_ENVIRONMENT = {
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  TOKEN_ENC_KEY: VALID_KEY,
};

describe("validateGmailSettings", () => {
  test("returns the settings with the decoded key", () => {
    const settings = validateGmailSettings(REAL_ENVIRONMENT);

    expect(settings.clientId).toBe("client-id");
    expect(settings.clientSecret).toBe("client-secret");
    expect([...settings.tokenKey]).toEqual(Array(KEY_BYTES).fill(KEY_BYTE));
  });

  test("names TOKEN_ENC_KEY when it is missing", () => {
    expect(() =>
      validateGmailSettings({ ...REAL_ENVIRONMENT, TOKEN_ENC_KEY: undefined }),
    ).toThrow(/TOKEN_ENC_KEY/);
  });

  test("names TOKEN_ENC_KEY when it is empty, as Compose passes an unset one", () => {
    expect(() =>
      validateGmailSettings({ ...REAL_ENVIRONMENT, TOKEN_ENC_KEY: "" }),
    ).toThrow(/TOKEN_ENC_KEY/);
  });

  test("names TOKEN_ENC_KEY when it does not decode to 32 bytes", () => {
    expect(() =>
      validateGmailSettings({ ...REAL_ENVIRONMENT, TOKEN_ENC_KEY: SHORT_KEY }),
    ).toThrow(/TOKEN_ENC_KEY/);
  });

  test("names TOKEN_ENC_KEY even when the client is fake", () => {
    expect(() => validateGmailSettings({ GMAIL_CLIENT: "fake" })).toThrow(
      /TOKEN_ENC_KEY/,
    );
  });

  test("names GOOGLE_CLIENT_ID when it is missing and the client is real", () => {
    expect(() =>
      validateGmailSettings({
        ...REAL_ENVIRONMENT,
        GOOGLE_CLIENT_ID: undefined,
      }),
    ).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() =>
      validateGmailSettings({
        ...REAL_ENVIRONMENT,
        GOOGLE_CLIENT_ID: "",
        GMAIL_CLIENT: "real",
      }),
    ).toThrow(/GOOGLE_CLIENT_ID/);
  });

  test("names GOOGLE_CLIENT_SECRET when it is missing and the client is real", () => {
    expect(() =>
      validateGmailSettings({
        ...REAL_ENVIRONMENT,
        GOOGLE_CLIENT_SECRET: undefined,
      }),
    ).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  test("accepts both Google variables missing when the client is fake", () => {
    expect(() =>
      validateGmailSettings({ TOKEN_ENC_KEY: VALID_KEY, GMAIL_CLIENT: "fake" }),
    ).not.toThrow();
  });

  test("names GMAIL_CLIENT for any other value", () => {
    expect(() =>
      validateGmailSettings({ ...REAL_ENVIRONMENT, GMAIL_CLIENT: "mock" }),
    ).toThrow(/GMAIL_CLIENT/);
  });
});

describe("readGmailSettings", () => {
  test("trims the values and does not validate them", () => {
    const settings = readGmailSettings({
      GOOGLE_CLIENT_ID: "  client-id ",
      TOKEN_ENC_KEY: "",
    });

    expect(settings.clientId).toBe("client-id");
    expect(settings.clientSecret).toBe("");
    expect(settings.tokenKey.length).toBe(0);
  });
});
