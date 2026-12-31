import { describe, expect, test } from "vitest";
import { linedPieces } from "../lined-pieces.ts";
import type { Piece } from "../named-skills.ts";

const PIECES: readonly Piece[] = [
  { text: "Built a ", tone: undefined },
  { text: "design system", tone: "skill" },
  { text: " in ", tone: undefined },
  { text: "React", tone: "technology" },
  { text: ".", tone: undefined },
];

describe("linedPieces", () => {
  test("gives each line its pieces, a highlight over a line's end in both, with no space there", () => {
    expect(linedPieces(PIECES, ["Built a design", "system in React."])).toEqual(
      [
        [
          { text: "Built a ", tone: undefined },
          { text: "design", tone: "skill" },
        ],
        [
          { text: "system", tone: "skill" },
          { text: " in ", tone: undefined },
          { text: "React", tone: "technology" },
          { text: ".", tone: undefined },
        ],
      ],
    );
  });

  test("takes runs of white space as one space", () => {
    const pieces = [{ text: " Built  the\n\u00a0forms. ", tone: undefined }];

    expect(linedPieces(pieces, ["Built the", "forms."])).toEqual([
      [{ text: "Built  the", tone: undefined }],
      [{ text: "forms.", tone: undefined }],
    ]);
  });

  test.each([
    ["another word", ["Built a design", "system in Vue."]],
    ["a word too few", ["Built a design", "system in"]],
    ["a word too many", ["Built a design", "system in React.", "Twice."]],
    ["a word broken in two", ["Built a des", "ign system in React."]],
  ])("gives undefined for lines with %s", (_case, lines) => {
    expect(linedPieces(PIECES, lines)).toBeUndefined();
  });
});
