// No wrapped text ends with one word on its last line, where the rule allows.
import type {
  ResumeSheet,
  SheetSection,
} from "@job-finder/resume-building/resume-sheet";
import { describe, expect, test } from "vitest";
import { drawResumePdf } from "../resume-pdf-layout.ts";
import { fontsOfPdf } from "./pdf-fonts.ts";

// An invented word about `length` times as wide as an "m", each about 8 points
// of a line that holds 468.
const word = (first: string, length = 12) => first + "m".repeat(length - 1);

// Four of these fit a line of every kind, and five fit none.
const WORDS = Array.from("abcdefghij", (first) => word(first));

const text = (from: number, to: number) => WORDS.slice(from, to).join(" ");

const NINE = text(0, 9);
const JOINED = [text(0, 4), text(4, 7), text(7, 9)];

// A label that leaves a skill row's first line about 320 points.
const LONG_LABEL = "Languages, frameworks and tools:";

async function madeOf(...sections: SheetSection[]) {
  const sheet: ResumeSheet = {
    name: undefined,
    title: undefined,
    contacts: [],
    sections,
  };
  const createdAt = "2026-01-15T12:00:00.000Z";
  const result = await drawResumePdf({ sheet, createdAt });
  if (result.kind !== "made") {
    throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
  }
  return result;
}

const skills = (label: string, names: string): SheetSection => ({
  kind: "skills",
  heading: "Skills",
  lines: [{ label, names }],
});

async function paragraphLines(paragraph: string) {
  const { layout } = await madeOf({
    kind: "paragraphs",
    heading: "Summary",
    paragraphs: [paragraph],
  });
  const [summary] = layout.sections;
  return summary?.kind === "paragraphs" ? summary.paragraphs[0] : undefined;
}

async function rowLines(label: string, names: string) {
  const { layout } = await madeOf(skills(label, names));
  const [section] = layout.sections;
  return section?.kind === "rows" ? section.rows[0] : undefined;
}

describe("a last line that would hold one word", () => {
  test("takes the word before it, in every kind of text that wraps", async () => {
    const { layout } = await madeOf(
      {
        kind: "paragraphs",
        heading: "Summary",
        paragraphs: [NINE],
        bullets: [NINE],
      },
      {
        kind: "entries",
        heading: "Projects",
        entries: [
          {
            heading: "Trail Map",
            dates: null,
            description: NINE,
            lines: [{ bankBulletId: 1, text: NINE }],
          },
        ],
      },
      skills("Tools:", NINE),
    );

    expect(layout.sections).toEqual([
      { kind: "paragraphs", paragraphs: [JOINED], bullets: [JOINED] },
      {
        kind: "entries",
        entries: [{ description: JOINED, bullets: [JOINED] }],
      },
      { kind: "rows", rows: [JOINED] },
    ]);
  });

  test("takes it where the two fit the last line's room, though not the first's", async () => {
    const [a, b, c] = [word("a"), word("b", 24), word("c", 24)];

    expect(await rowLines(LONG_LABEL, `${a} ${b} ${c}`)).toEqual([
      a,
      `${b} ${c}`,
    ]);
  });

  test("is left where the line before holds one word", async () => {
    const [a, b] = [word("a", 24), word("b", 24)];

    expect(await rowLines(LONG_LABEL, `${a} ${b}`)).toEqual([a, b]);
  });

  test("is left where the two words are wider than the last line's room", async () => {
    const [a, b, c] = [word("a", 6), word("b", 36), word("c", 24)];

    expect(await paragraphLines(`${a} ${b} ${c}`)).toEqual([`${a} ${b}`, c]);
  });
});

test("changes no text of one line, and none whose last line holds two words", async () => {
  expect(await paragraphLines(text(0, 3))).toEqual([text(0, 3)]);
  expect(await paragraphLines(text(0, 10))).toEqual([
    text(0, 4),
    text(4, 8),
    text(8, 10),
  ]);
});

test("keeps a bold phrase bold on both lines where the new break cuts it", async () => {
  const phrase = text(6, 8);
  const start = NINE.indexOf(phrase);

  const { pdf } = await madeOf({
    kind: "paragraphs",
    heading: "Summary",
    paragraphs: [NINE],
    bold: {
      paragraphs: [[{ start, end: start + phrase.length }]],
      bullets: [],
    },
  });

  const fonts = await fontsOfPdf(pdf);
  expect(fonts.slice(1)).toEqual([
    [text(0, 4), "IBMPlexSans"],
    [text(4, 6), "IBMPlexSans"],
    [WORDS[6], "IBMPlexSans-SmBld"],
    [WORDS[7], "IBMPlexSans-SmBld"],
    [WORDS[8], "IBMPlexSans"],
  ]);
});
