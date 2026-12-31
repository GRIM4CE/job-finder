import { describe, expect, test } from "vitest";
import { pairRowOf } from "../pair-words.ts";

describe("what a pair's row says", () => {
  test.each([
    ["proof", 0, { between: "proves" }],
    ["close", 0, { between: "comes close to" }],
    ["close", 1, { between: "and", after: "both ways" }],
  ] as const)("for %s, both ways %s", (strength, is_both_ways, words) => {
    const row = {
      id: 7,
      technology: "React",
      counts_for: "Vue",
      strength,
      is_both_ways,
      created_at: "2026-12-23T12:00:00.000Z",
    };

    expect(pairRowOf(row)).toEqual({
      id: 7,
      first: "React",
      second: "Vue",
      ...words,
    });
  });
});
