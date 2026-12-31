import { describe, expect, test } from "vitest";
import { validateWorkerSettings } from "../worker-settings.ts";

const TOKEN_KEY = Buffer.alloc(32, 1).toString("base64");
const VALID = {
  DATABASE_PATH: "./data/job-finder.sqlite",
  TOKEN_ENC_KEY: TOKEN_KEY,
  GOOGLE_CLIENT_ID: "a-client-id",
  GOOGLE_CLIENT_SECRET: "a-client-secret",
  ANTHROPIC_API_KEY: "a-made-up-key",
  TYPESAFE_API_KEY: "another-made-up-key",
};

describe("validateWorkerSettings", () => {
  test("returns the database path and the Gmail settings", () => {
    const settings = validateWorkerSettings(VALID);

    expect(settings.database.databasePath).toBe("./data/job-finder.sqlite");
    expect(settings.gmail.clientId).toBe("a-client-id");
    expect(settings.gmail.tokenKey).toHaveLength(32);
  });

  test("names DATABASE_PATH when it is missing", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, DATABASE_PATH: undefined }),
    ).toThrow(/DATABASE_PATH/);
  });

  test("names TOKEN_ENC_KEY when it is missing", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, TOKEN_ENC_KEY: undefined }),
    ).toThrow(/TOKEN_ENC_KEY/);
  });

  test("accepts a missing OWNER_LOGIN and a missing APP_ORIGIN", () => {
    expect(() => validateWorkerSettings(VALID)).not.toThrow();
  });

  test("needs the Google client unless the Gmail client is fake", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, GOOGLE_CLIENT_ID: undefined }),
    ).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() =>
      validateWorkerSettings({
        DATABASE_PATH: VALID.DATABASE_PATH,
        TOKEN_ENC_KEY: TOKEN_KEY,
        GMAIL_CLIENT: "fake",
        CLAUDE_CLIENT: "fake",
        TYPESAFE_CLIENT: "fake",
      }),
    ).not.toThrow();
  });

  test("accepts LISTING_CLIENT unset, empty, real and fake, and says which", () => {
    expect(validateWorkerSettings(VALID).listingClient).toBe("real");
    expect(
      validateWorkerSettings({ ...VALID, LISTING_CLIENT: "" }).listingClient,
    ).toBe("real");
    expect(
      validateWorkerSettings({ ...VALID, LISTING_CLIENT: "real" })
        .listingClient,
    ).toBe("real");
    expect(
      validateWorkerSettings({ ...VALID, LISTING_CLIENT: "fake" })
        .listingClient,
    ).toBe("fake");
  });

  test("names LISTING_CLIENT when it is anything else", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, LISTING_CLIENT: "mock" }),
    ).toThrow(/LISTING_CLIENT/);
  });

  test.each([
    [undefined, "real"],
    ["", "real"],
    ["real", "real"],
    ["fake", "fake"],
  ])("accepts JOB_BOARD_CLIENT %j and says %s", (value, chosen) => {
    expect(
      validateWorkerSettings({ ...VALID, JOB_BOARD_CLIENT: value })
        .jobBoardClient,
    ).toBe(chosen);
  });

  test("names JOB_BOARD_CLIENT when it is anything else", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, JOB_BOARD_CLIENT: "mock" }),
    ).toThrow(/JOB_BOARD_CLIENT/);
  });
});

describe("the Claude settings", () => {
  test("returns the choice, the key and the daily cap, which is 5 when unset", () => {
    expect(validateWorkerSettings(VALID).anthropic).toEqual({
      claudeClient: "real",
      apiKey: "a-made-up-key",
      dailyCapDollars: 5,
    });
    expect(
      validateWorkerSettings({ ...VALID, MODEL_DAILY_CAP_DOLLARS: "9" })
        .anthropic.dailyCapDollars,
    ).toBe(9);
  });

  test("names ANTHROPIC_API_KEY when it is missing, unless CLAUDE_CLIENT is fake", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, ANTHROPIC_API_KEY: undefined }),
    ).toThrow(/ANTHROPIC_API_KEY/);
    expect(
      validateWorkerSettings({
        ...VALID,
        ANTHROPIC_API_KEY: undefined,
        CLAUDE_CLIENT: "fake",
      }).anthropic.claudeClient,
    ).toBe("fake");
  });

  test("names CLAUDE_CLIENT and MODEL_DAILY_CAP_DOLLARS when they are wrong", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, CLAUDE_CLIENT: "mock" }),
    ).toThrow(/CLAUDE_CLIENT/);
    expect(() =>
      validateWorkerSettings({ ...VALID, MODEL_DAILY_CAP_DOLLARS: "2.5" }),
    ).toThrow(/MODEL_DAILY_CAP_DOLLARS/);
  });
});

describe("the TypeSafe settings", () => {
  test("returns the choice and the key", () => {
    expect(validateWorkerSettings(VALID).typesafe).toEqual({
      typesafeClient: "real",
      apiKey: "another-made-up-key",
    });
  });

  test("names TYPESAFE_API_KEY when it is missing, unless TYPESAFE_CLIENT is fake", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, TYPESAFE_API_KEY: undefined }),
    ).toThrow(/TYPESAFE_API_KEY/);
    expect(
      validateWorkerSettings({
        ...VALID,
        TYPESAFE_API_KEY: undefined,
        TYPESAFE_CLIENT: "fake",
      }).typesafe.typesafeClient,
    ).toBe("fake");
  });

  test("names TYPESAFE_CLIENT when it is wrong", () => {
    expect(() =>
      validateWorkerSettings({ ...VALID, TYPESAFE_CLIENT: "mock" }),
    ).toThrow(/TYPESAFE_CLIENT/);
  });
});
