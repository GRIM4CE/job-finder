import { describe, expect, test } from "vitest";
import { linedPieces, splitAtLastWord } from "../lined-pieces.ts";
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

describe("splitAtLastWord", () => {
  const plain = (text: string): Piece => ({ text, tone: undefined });
  const skill = (text: string): Piece => ({ text, tone: "skill" });

  test.each<[string, Piece[], Piece[], Piece[]]>([
    [
      "a last word that is part of a plain piece",
      [skill("Testing"), plain(" for each release")],
      [skill("Testing"), plain(" for each ")],
      [plain("release")],
    ],
    [
      "a last word inside a marked piece that also holds earlier words",
      [plain("Built a "), skill("design system")],
      [plain("Built a "), skill("design ")],
      [skill("system")],
    ],
    [
      "a last word whose full stop is a piece of its own",
      [plain("Built in "), skill("React"), plain(".")],
      [plain("Built in ")],
      [skill("React"), plain(".")],
    ],
    [
      "a text with white space at its end",
      [plain("Built the forms. \n")],
      [plain("Built the ")],
      [plain("forms. \n")],
    ],
    [
      "a text of one word",
      [skill("Mentoring"), plain(".")],
      [],
      [skill("Mentoring"), plain(".")],
    ],
  ])("cuts %s", (_case, pieces, before, lastWord) => {
    expect(splitAtLastWord(pieces)).toEqual([before, lastWord]);
  });
});
