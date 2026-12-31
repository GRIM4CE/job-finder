import { describe, expect, test } from "vitest";
import { reviewWordsOf } from "../review-words.ts";

const comment = (id: number) => ({
  id,
  kind: "weak_fit" as const,
  note: `Note ${String(id)}.`,
});

const line = (
  text: string,
  facts: { isBad?: boolean; canRetry?: boolean } = {},
) => ({
  kind: "line",
  text,
  isBad: false,
  canRetry: false,
  ...facts,
});

describe("reviewWordsOf", () => {
  test.each([
    ["waiting", line("Reviewing the resume.")],
    ["done", line("No comments.")],
    [
      "over_budget",
      line("Skipped: over the model budget.", { canRetry: true }),
    ],
    [
      "failed",
      line("The review could not be done.", { isBad: true, canRetry: true }),
    ],
  ] as const)("says what a %s review with no comment holds", (state, words) => {
    expect(reviewWordsOf(state, [])).toEqual(words);
  });

  test("counts the comments of a done review and names each one's kind", () => {
    expect(reviewWordsOf("done", [comment(1), comment(2)])).toEqual({
      kind: "comments",
      countText: "2 comments",
      comments: [
        { id: 1, kindName: "Weak fit", note: "Note 1." },
        { id: 2, kindName: "Weak fit", note: "Note 2." },
      ],
    });
  });

  test("says 1 comment for one", () => {
    expect(reviewWordsOf("done", [comment(1)])).toMatchObject({
      countText: "1 comment",
    });
  });
});
