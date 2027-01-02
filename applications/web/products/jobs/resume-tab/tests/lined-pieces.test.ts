import type { ResumeContent } from "@job-finder/database/resume-queries";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { boldedPieces, linedPieces, splitAtLastWord } from "../lined-pieces.ts";
import type { Piece } from "../named-skills.ts";
import { ResumePaper } from "../resume-paper";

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

describe("boldedPieces", () => {
  // "design", inside a marked skill, and "React", which is one whole.
  const spans = [
    { start: 8, end: 14 },
    { start: 25, end: 30 },
  ];

  test("cuts at each span's ends and at the PDF's lines, a marked skill inside a span being both", () => {
    const bolded = boldedPieces(PIECES, spans);

    expect(linedPieces(bolded, ["Built a design", "system in React."])).toEqual(
      [
        [
          { text: "Built a ", tone: undefined },
          { text: "design", tone: "skill", isBold: true },
        ],
        [
          { text: "system", tone: "skill" },
          { text: " in ", tone: undefined },
          { text: "React", tone: "technology", isBold: true },
          { text: ".", tone: undefined },
        ],
      ],
    );
  });

  test("cuts a plain text at a span's ends", () => {
    const pieces = [{ text: "Ran the team.", tone: undefined }];

    expect(boldedPieces(pieces, [{ start: 8, end: 12 }])).toEqual([
      { text: "Ran the ", tone: undefined },
      { text: "team", tone: undefined, isBold: true },
      { text: ".", tone: undefined },
    ]);
  });

  test("leaves the pieces as they are with no span", () => {
    expect(boldedPieces(PIECES, [])).toEqual(PIECES);
  });
});

// The sheet of a resume with this top, with no PDF's lines and the notes off.
function sheetMarkupOf(top: NonNullable<ResumeContent["summary"]>["top"]) {
  const content = {
    summary: { text: "UI engineer.", top },
    jobs: [],
    projects: [],
  };
  return renderToStaticMarkup(
    createElement(ResumePaper, {
      content,
      phone: undefined,
      layout: undefined,
      notes: undefined,
      misses: undefined,
      className: "",
    }),
  );
}

describe("a stored resume's summary", () => {
  const sentence = { id: "intro", text: "UI engineer." };
  const line = { id: "proof-feed", text: "Shipped a feed." };
  const span = [{ start: 0, end: 2 }];

  test("has nothing bold with no spans", () => {
    const markup = sheetMarkupOf({ sentence, fits: [], results: [line] });

    expect(markup).toContain("UI engineer.");
    expect(markup).toContain("Shipped a feed.");
    expect(markup).not.toContain("<b");
  });

  test("has the words of its spans bold", () => {
    const markup = sheetMarkupOf({
      sentence: { ...sentence, bold: span },
      fits: [],
      results: [{ ...line, bold: span }],
    });

    expect(
      [...markup.matchAll(/<b [^>]*>([^<]*)<\/b>/g)].map(([, w]) => w),
    ).toEqual(["UI", "Sh"]);
  });
});
