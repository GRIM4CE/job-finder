import { describe, expect, test } from "vitest";
import { validateDatabaseSettings } from "../database-settings.ts";

describe("validateDatabaseSettings", () => {
  test("throws an error naming DATABASE_PATH when it is missing", () => {
    expect(() => validateDatabaseSettings({})).toThrow(/DATABASE_PATH/);
  });

  test("throws an error naming DATABASE_PATH when it is empty or only spaces", () => {
    expect(() => validateDatabaseSettings({ DATABASE_PATH: "" })).toThrow(
      /DATABASE_PATH/,
    );
    expect(() => validateDatabaseSettings({ DATABASE_PATH: "  " })).toThrow(
      /DATABASE_PATH/,
    );
  });

  test("returns the path when it is set", () => {
    expect(
      validateDatabaseSettings({ DATABASE_PATH: "./data/job-finder.sqlite" }),
    ).toEqual({ databasePath: "./data/job-finder.sqlite" });
  });
});
