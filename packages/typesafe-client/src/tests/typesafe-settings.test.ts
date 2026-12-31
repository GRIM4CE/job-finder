import { describe, expect, test } from "vitest";
import { validateTypeSafeSettings } from "../typesafe-settings.ts";

describe("validateTypeSafeSettings", () => {
  test("returns the choice and the trimmed key", () => {
    expect(
      validateTypeSafeSettings({ TYPESAFE_API_KEY: " a-made-up-key " }),
    ).toEqual({ typesafeClient: "real", apiKey: "a-made-up-key" });
  });

  test("needs TYPESAFE_API_KEY unless TYPESAFE_CLIENT is fake", () => {
    expect(() => validateTypeSafeSettings({})).toThrow(/TYPESAFE_API_KEY/);
    expect(() => validateTypeSafeSettings({ TYPESAFE_API_KEY: " " })).toThrow(
      /TYPESAFE_API_KEY/,
    );
    expect(() => validateTypeSafeSettings({ TYPESAFE_CLIENT: "real" })).toThrow(
      /TYPESAFE_API_KEY/,
    );
    expect(validateTypeSafeSettings({ TYPESAFE_CLIENT: "fake" })).toEqual({
      typesafeClient: "fake",
      apiKey: "",
    });
  });

  test("names TYPESAFE_CLIENT when it is wrong, even with a key", () => {
    expect(() =>
      validateTypeSafeSettings({
        TYPESAFE_API_KEY: "a-made-up-key",
        TYPESAFE_CLIENT: "nope",
      }),
    ).toThrow(/TYPESAFE_CLIENT/);
  });
});
