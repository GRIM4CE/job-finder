import { describe, expect, test } from "vitest";
import { readPostingTask } from "../posting-task.ts";

const KIND = "read_listing";

describe("readPostingTask", () => {
  test("returns the posting id and ignores the budget only for true", () => {
    expect(readPostingTask({ postingId: 7, ignoreBudget: true }, KIND)).toEqual(
      { postingId: 7, isBudgetIgnored: true },
    );
  });

  test.each([{ postingId: 7 }, { postingId: 7, ignoreBudget: "true" }])(
    "does not ignore the budget for %j",
    (payload) => {
      expect(readPostingTask(payload, KIND)).toEqual({
        postingId: 7,
        isBudgetIgnored: false,
      });
    },
  );

  test.each([null, [], {}, { postingId: "7" }, { postingId: 1.5 }])(
    "throws for %j with the kind's name",
    (payload) => {
      expect(() => readPostingTask(payload, KIND)).toThrow(
        "The read_listing payload has no postingId.",
      );
    },
  );
});
