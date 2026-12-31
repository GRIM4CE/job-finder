import { describe, expect, test } from "vitest";
import { reviewKindName } from "../review-kinds.ts";

describe("reviewKindName", () => {
  test.each([
    ["awkward_wording", "Awkward wording"],
    ["weak_fit", "Weak fit"],
    ["missing_keyword", "Missing keyword"],
    ["repetition", "Repetition"],
  ] as const)("gives %s the words %s", (kind, words) => {
    expect(reviewKindName(kind)).toBe(words);
  });
});
