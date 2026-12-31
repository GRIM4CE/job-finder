import { describe, expect, test } from "vitest";
import {
  readDailyCapDollars,
  validateAnthropicSettings,
} from "../anthropic-settings.ts";

describe("readDailyCapDollars", () => {
  test("is 5 when MODEL_DAILY_CAP_DOLLARS is unset, empty or blank", () => {
    expect(readDailyCapDollars({})).toBe(5);
    expect(readDailyCapDollars({ MODEL_DAILY_CAP_DOLLARS: "" })).toBe(5);
    expect(readDailyCapDollars({ MODEL_DAILY_CAP_DOLLARS: "  " })).toBe(5);
  });

  test("accepts a whole number of dollars, 0 included, trimmed", () => {
    expect(readDailyCapDollars({ MODEL_DAILY_CAP_DOLLARS: "0" })).toBe(0);
    expect(readDailyCapDollars({ MODEL_DAILY_CAP_DOLLARS: " 12 " })).toBe(12);
  });

  test.each(["-1", "2.5", "1e3", "five", "$5", "0x10", "99999999999999999999"])(
    "names MODEL_DAILY_CAP_DOLLARS when it is %s",
    (value) => {
      expect(() =>
        readDailyCapDollars({ MODEL_DAILY_CAP_DOLLARS: value }),
      ).toThrow(/MODEL_DAILY_CAP_DOLLARS/);
    },
  );
});

describe("validateAnthropicSettings", () => {
  test("returns the choice, the key and the cap", () => {
    expect(
      validateAnthropicSettings({
        ANTHROPIC_API_KEY: " a-made-up-key ",
        MODEL_DAILY_CAP_DOLLARS: "8",
      }),
    ).toEqual({
      claudeClient: "real",
      apiKey: "a-made-up-key",
      dailyCapDollars: 8,
    });
  });

  test("needs ANTHROPIC_API_KEY unless CLAUDE_CLIENT is fake", () => {
    expect(() => validateAnthropicSettings({})).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => validateAnthropicSettings({ ANTHROPIC_API_KEY: " " })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
    expect(() => validateAnthropicSettings({ CLAUDE_CLIENT: "real" })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
    expect(validateAnthropicSettings({ CLAUDE_CLIENT: "fake" })).toEqual({
      claudeClient: "fake",
      apiKey: "",
      dailyCapDollars: 5,
    });
  });

  test("names MODEL_DAILY_CAP_DOLLARS and CLAUDE_CLIENT when they are wrong", () => {
    const valid = { ANTHROPIC_API_KEY: "a-made-up-key" };

    expect(() =>
      validateAnthropicSettings({ ...valid, MODEL_DAILY_CAP_DOLLARS: "-3" }),
    ).toThrow(/MODEL_DAILY_CAP_DOLLARS/);
    expect(() =>
      validateAnthropicSettings({ ...valid, CLAUDE_CLIENT: "nope" }),
    ).toThrow(/CLAUDE_CLIENT/);
  });

  test("never puts the key in an error message", () => {
    expect(() =>
      validateAnthropicSettings({
        ANTHROPIC_API_KEY: "made-up-secret-value",
        MODEL_DAILY_CAP_DOLLARS: "-3",
      }),
    ).toThrow(expect.not.stringContaining("made-up-secret-value"));
  });
});
