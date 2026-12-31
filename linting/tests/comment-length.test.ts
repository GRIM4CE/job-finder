import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { commentLength } from "../comment-length.ts";

const linter = new Linter();

function problemsIn(source: string): string[] {
  return linter
    .verify(source, {
      plugins: { local: { rules: { "comment-length": commentLength } } },
      rules: { "local/comment-length": "error" },
    })
    .map((message) => message.message);
}

describe("commentLength", () => {
  it.each([
    ["three lines", "// a\n// b\n// c\nconst x = 1;"],
    ["a three-line block comment", "/* a\n b\n c */\nconst x = 1;"],
    [
      "a comment after code and one for the next statement",
      "const x = 1; // a\n// b\n// c\n// d\nconst y = 2;",
    ],
    [
      "two comments with code between them",
      "// a\n// b\nconst x = 1;\n// c\n// d\nconst y = 2;",
    ],
    [
      "a directive above three lines",
      "// @ts-expect-error -- a reason\n// a\n// b\n// c\nconst x = 1;",
    ],
  ])("accepts %s", (_name, source) => {
    expect(problemsIn(source)).toEqual([]);
  });

  it.each([
    ["four lines", "// a\n// b\n// c\n// d\nconst x = 1;"],
    ["a four-line block comment", "/* a\n b\n c\n d */\nconst x = 1;"],
    ["four lines split by a blank line", "// a\n// b\n\n// c\n// d\nlet x;"],
    [
      "four lines that only start like a directive",
      "// @ts-a\n// eslint-disabled\n// c\n// d\nlet x;",
    ],
    ["four lines at the end of a file", "let x;\n// a\n// b\n// c\n// d"],
  ])("refuses %s", (_name, source) => {
    expect(problemsIn(source)).toEqual([
      expect.stringContaining("A comment of 4 lines; the limit is 3."),
    ]);
  });
});
