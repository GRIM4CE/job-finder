import type {
  CountedPosting,
  PostingAsk,
} from "@job-finder/database/posting-ask-queries";
import { describe, expect, test } from "vitest";
import { panelLinesOf } from "../posting-lines.ts";

const LABELS = ["critical", "required", "preferred", "mentioned"] as const;

const lineOf = (postingId: number, label: PostingAsk["label"]) =>
  `Line ${String(postingId)} is ${label}.`;

function postingsUpTo(count: number): Map<number, CountedPosting> {
  return new Map(
    Array.from({ length: count }, (_, place) => {
      const id = place + 1;
      const posting = {
        id,
        title: `Title ${String(id)}`,
        company: `Company ${String(id)}`,
        description: LABELS.map((label) => lineOf(id, label)).join("\n"),
      };
      return [id, posting];
    }),
  );
}

function ask(postingId: number, label: PostingAsk["label"]): PostingAsk {
  return {
    postingId,
    label,
    name: "React",
    kind: "technology",
    quotes: JSON.stringify([lineOf(postingId, label)]),
  };
}

const linesOf = (asks: readonly PostingAsk[]) =>
  panelLinesOf(asks, postingsUpTo(9)).map(({ line }) => line);

describe("the lines of a panel", () => {
  test("are the posting's sentences, each with its title and company", () => {
    expect(panelLinesOf([ask(2, "required")], postingsUpTo(2))).toEqual([
      {
        postingId: 2,
        line: lineOf(2, "required"),
        title: "Title 2",
        company: "Company 2",
      },
    ]);
  });

  test("are at most three, by label and then from the highest posting id", () => {
    const asks = [
      ask(1, "critical"),
      ask(2, "mentioned"),
      ask(3, "preferred"),
      ask(4, "required"),
      ask(5, "required"),
    ];

    expect(linesOf(asks)).toEqual([
      lineOf(1, "critical"),
      lineOf(5, "required"),
      lineOf(4, "required"),
    ]);
  });

  test("put preferred before mentioned", () => {
    expect(linesOf([ask(9, "mentioned"), ask(1, "preferred")])).toEqual([
      lineOf(1, "preferred"),
      lineOf(9, "mentioned"),
    ]);
  });

  test("are one a job, from the heaviest ask of a job with two", () => {
    const asks = [ask(1, "preferred"), ask(1, "critical"), ask(2, "required")];

    expect(linesOf(asks)).toEqual([
      lineOf(1, "critical"),
      lineOf(2, "required"),
    ]);
  });

  test("pass over a job whose ask gives no line, for the next", () => {
    const noLine = { ...ask(4, "critical"), quotes: "[]" };
    const asks = [noLine, ask(3, "required"), ask(2, "required")];

    expect(linesOf([...asks, ask(1, "required")])).toEqual([
      lineOf(3, "required"),
      lineOf(2, "required"),
      lineOf(1, "required"),
    ]);
  });
});

describe("the lines of a panel with parts of the jobs given", () => {
  test("hold the first three of each part, in the panel's order", () => {
    const asks = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => ask(id, "required"));
    const parts = [new Set([1, 2, 3, 4, 5, 6, 7, 8]), new Set([1, 2])];

    const lines = panelLinesOf(asks, postingsUpTo(9), parts);

    expect(lines.map(({ postingId }) => postingId)).toEqual([8, 7, 6, 2, 1]);
  });

  test("pass over a job whose posting gives no line", () => {
    const asks = [{ ...ask(3, "critical"), quotes: "[]" }, ask(2, "required")];

    const lines = panelLinesOf(asks, postingsUpTo(9), [new Set([2, 3])]);

    expect(lines.map(({ postingId }) => postingId)).toEqual([2]);
  });
});
