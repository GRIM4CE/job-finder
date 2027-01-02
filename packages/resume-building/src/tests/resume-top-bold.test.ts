// Which words of a resume's top are bold, and where they stand.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { ResumeTop, TopPiece } from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { resumeContentOf } from "../resume-content.ts";
import { paragraphOf, topOf } from "../resume-top.ts";
import { askOf, bulletOf, readOf } from "./small-bank.ts";
import {
  fitOf,
  type Given,
  INTRO,
  onPageOf,
  proofOf,
  rowOf,
  SKILLS,
  startOf,
  TITLE,
  topFor,
  topInputOf,
} from "./top-inputs.ts";

// The words of each span, in the order the spans come.
const wordsOfSpans = (text: string, spans: TopPiece["bold"] = []) =>
  spans.map(({ start, end }) => text.slice(start, end));
const boldOf = (piece: TopPiece) => wordsOfSpans(piece.text, piece.bold);
// The bold words of each piece of a top, in the order they are read.
const boldIn = ({ sentence, fits, results = [] }: ResumeTop) =>
  [...(sentence ? [sentence] : []), ...fits, ...results].map(boldOf);

describe("what is bold", () => {
  test("is the title and the one technology, on a first sentence alone", () => {
    const read = readOf([askOf(1, "React", "preferred")]);

    expect(boldIn(topFor({ pieces: [INTRO], skills: SKILLS, read }))).toEqual([
      [TITLE, "React"],
    ]);
  });

  test("has no title with no first sentence, and no span on a piece with no mark", () => {
    const top = topFor({
      pieces: [
        fitOf("mentors", ["mentoring"], { text: "**mentors** the team" }),
        fitOf("tests", ["testing"], { text: "owns the tests" }),
        proofOf("line", ["a"]),
      ],
      read: readOf([
        askOf(1, "mentoring", "preferred", "people"),
        askOf(2, "testing", "required", "duty"),
      ]),
      rows: [rowOf(1), rowOf(2), onPageOf("a", 1)],
    });

    expect(boldIn(top)).toEqual([[], ["mentors"], []]);
    expect(top.fits[0]).not.toHaveProperty("bold");
    expect(top.results?.[0]).not.toHaveProperty("bold");
  });

  const vue = askOf(1, "Vue", "preferred");
  const mentoring = askOf(2, "Mentoring", "required", "people");
  const asks = { asks: ["mentoring"] };

  test.each([
    [
      "a technology asked for, and no asks on the entry",
      [vue, mentoring],
      {},
      ["Vue"],
    ],
    ["only one of the entry's asks", [mentoring], asks, ["speed"]],
    ["both", [vue, mentoring], asks, ["Vue", "speed"]],
    [
      "both only mentioned",
      [
        askOf(1, "Vue", "mentioned"),
        askOf(2, "mentoring", "mentioned", "people"),
      ],
      asks,
      [],
    ],
    [
      "the entry's ask as a technology",
      [askOf(1, "mentoring", "required")],
      asks,
      [],
    ],
  ])("in a result line, with %s", (_case, read, facts, bold) => {
    const [line] =
      topFor({
        pieces: [
          proofOf("line", ["a"], { text: "**Vue** for **speed**", ...facts }),
        ],
        bullets: [bulletOf("a", "Built it.", { technology: ["Vue"] })],
        rows: [onPageOf("a", 1)],
        read: readOf(read),
      }).results ?? [];

    expect(boldOf(line)).toEqual(bold);
  });

  test("in a result line, a technology of requires by another of its spellings", () => {
    const top = topFor({
      pieces: [
        proofOf("line", ["a"], {
          text: "Served **GraphQL**",
          requires: ["GraphQL"],
        }),
      ],
      rows: [onPageOf("a", 1)],
      read: readOf([askOf(1, "GQL", "required")]),
      rules: { pairs: [], swaps: [{ term: "GraphQL", equalTerm: "GQL" }] },
    });

    expect(boldIn(top)).toEqual([["GraphQL"]]);
  });
});

const techAsks = (vue: AskRow["label"], typeScript: AskRow["label"]) => [
  askOf(1, "Vue", vue),
  askOf(2, "TypeScript", typeScript),
  askOf(3, "React", "preferred"),
];
const DUTIES = [
  askOf(4, "testing", "critical", "duty"),
  askOf(5, "mentoring", "required", "people"),
  askOf(6, "writing", "preferred", "duty"),
  askOf(7, "planning", "required", "duty"),
  askOf(8, "hiring", "critical", "people"),
];
const marked = (name: string, text: string) => fitOf(name, [name], { text });
// A result line on a bullet of its own name, whose keywords answer these asks.
const markedLine = (id: string, text: string, asks: string[]) =>
  proofOf(id, [id], { text, asks });

describe("the ceiling of eight bold spots", () => {
  const bold = (techs: readonly AskRow[], pieces: Given["pieces"]) =>
    boldIn(
      topFor({
        pieces: [INTRO, ...pieces],
        skills: SKILLS,
        read: readOf([...techs, ...DUTIES]),
        rows: [
          rowOf(4),
          rowOf(5),
          rowOf(6),
          onPageOf("first", 4),
          onPageOf("second", 6),
        ],
        bullets: [
          bulletOf("first", "Built it.", { technology: ["React"] }),
          bulletOf("second", "Ran it."),
        ],
      }),
    );

  test("keeps the title, then must-have technologies, then fit marks before result marks", () => {
    expect(
      bold(techAsks("critical", "required"), [
        marked("testing", "**a** **b** **c**"),
        marked("mentoring", "**d** **e** **f**"),
        markedLine("first", "**hiring**", ["hiring"]),
      ]),
    ).toEqual([
      [TITLE, "Vue.js", "TypeScript"],
      ["a", "b", "c"],
      ["d", "e"],
      [],
    ]);
  });

  test("keeps inside a step a spot for a critical ask before an earlier required one", () => {
    expect(
      bold(techAsks("critical", "required"), [
        marked("testing", "**a** **b**"),
        marked("mentoring", "**c** **d**"),
        markedLine("first", "**planning**", ["planning"]),
        markedLine("second", "**hiring**", ["hiring"]),
      ]),
    ).toEqual([
      [TITLE, "Vue.js", "TypeScript"],
      ["a", "b"],
      ["c", "d"],
      [],
      ["hiring"],
    ]);
  });

  test("keeps every result mark before a preferred ask's, then reading order", () => {
    expect(
      bold(techAsks("preferred", "preferred"), [
        marked("testing", "**a** **b** **c**"),
        marked("writing", "**d**"),
        markedLine("first", "**React** then **hiring**", ["hiring"]),
      ]),
    ).toEqual([
      [TITLE, "Vue.js", "TypeScript"],
      ["a", "b", "c"],
      [],
      ["React", "hiring"],
    ]);
  });
});

test("paragraphOf has the summary's words, and each span over its piece's words", () => {
  const input = topInputOf({
    pieces: [
      INTRO,
      marked("testing", "**owns** the **tests**"),
      marked("mentoring", "mentors the **team**"),
      marked("writing", "writes **docs**"),
    ],
    skills: SKILLS,
    read: readOf([askOf(1, "React", "required"), ...DUTIES]),
    rows: [rowOf(4), rowOf(5), rowOf(6)],
  });
  const { text, bold } = paragraphOf(topOf(input));

  expect(text).toBe(
    `${startOf("React")} Owns the tests, mentors the team and writes docs.`,
  );
  expect(resumeContentOf(input).summary?.text).toBe(text);
  expect(wordsOfSpans(text, bold)).toEqual([
    TITLE,
    "React",
    "Owns",
    "tests",
    "team",
    "docs",
  ]);
});
