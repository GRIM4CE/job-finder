import { describe, expect, it } from "vitest";
import { pullLineOf } from "../pull-words.ts";

describe("pullLineOf", () => {
  it.each([
    [{ kind: "no_address" }, "Save the file's address first.", true],
    [{ kind: "added", version: "1.1.0" }, "Pulled version 1.1.0.", false],
    [
      { kind: "added", version: "1.1.0", previousVersion: "1.0.0" },
      "Updated from 1.0.0 to 1.1.0.",
      false,
    ],
    [
      { kind: "same", savedVersion: "1.1.0" },
      "No new version, still 1.1.0. If you just published, the site may still be deploying. Try again in a few minutes.",
      false,
    ],
    [
      { kind: "older", version: "1.0.0", savedVersion: "1.1.0" },
      "The site has version 1.0.0, older than your 1.1.0. Your copy was kept.",
      true,
    ],
    [
      { kind: "failed", failure: "unreachable" },
      "The file couldn't be reached.",
      true,
    ],
    [{ kind: "failed", failure: "not_json" }, "The file isn't JSON.", true],
    [
      { kind: "failed", failure: "wrong_shape" },
      "The file is missing something Job Finder needs.",
      true,
    ],
    [
      { kind: "failed", failure: "unknown_major_version" },
      "Job Finder can't read this version of the file.",
      true,
    ],
  ] as const)("says %j as %s", (outcome, text, isFailure) => {
    expect(pullLineOf(outcome)).toEqual({ text, isFailure });
  });
});
