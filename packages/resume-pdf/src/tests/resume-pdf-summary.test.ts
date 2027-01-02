// The summary in the drawn PDF: its result lines and its bold words.
import type { SheetSection } from "@job-finder/resume-building/resume-sheet";
import { describe, expect, test } from "vitest";
import { readPdfLines } from "../read-pdf-lines.ts";
import { fontsOfPdf } from "./pdf-fonts.ts";
import { drawn, madeOf, PROJECTS, sheetWith } from "./sheet-inputs.ts";

const LEFT = 72;
const RESULT_LEFT = 97.5;

describe("the result lines under the summary", () => {
  const LONG = Array.from(
    { length: 30 },
    (_, at) => `result ${String(at + 1)}`,
  ).join(" ");
  const PARAGRAPH = "Builds screens.";
  const summaryOf = (paragraphs: readonly string[]): SheetSection => ({
    kind: "paragraphs",
    heading: "Summary",
    paragraphs,
    bullets: [LONG, "Replaced the portal."],
  });

  // The lines between two headings, and the layout's summary.
  async function drawnWith(paragraphs: readonly string[]) {
    const sections = [summaryOf(paragraphs), PROJECTS];
    const { pdf, layout } = await madeOf(sheetWith({ sections }));
    const { lines } = await readPdfLines(pdf);
    const at = (text: string) => lines.findIndex((line) => line.text === text);
    const between = lines.slice(at("SUMMARY") + 1, at("PROJECTS"));
    const [summary] = layout.sections;
    const heading = lines[at("SUMMARY")];
    const next = lines[at("PROJECTS")];
    return { heading, next, between, summary };
  }

  test("are drawn further in, below the paragraph and above the next heading", async () => {
    const { next, between, summary } = await drawnWith([PARAGRAPH]);

    const [paragraph, ...results] = between;
    expect([paragraph.text, paragraph.left]).toEqual([PARAGRAPH, LEFT]);
    expect(results.length).toBeGreaterThan(2);
    for (const line of results) {
      expect(Math.abs(line.left - RESULT_LEFT)).toBeLessThanOrEqual(0.5);
      expect(line.baseline).toBeGreaterThan(paragraph.baseline);
      expect(line.baseline).toBeLessThan(next.baseline);
    }
    const kept =
      summary?.kind === "paragraphs" ? (summary.bullets ?? []) : undefined;
    expect(kept).toHaveLength(2);
    expect(kept?.[0].length).toBeGreaterThan(1);
    expect(kept?.flat()).toEqual(results.map(({ text }) => text));
  });

  test("stand a job's bullet gap apart, and the next heading as far as after a paragraph", async () => {
    const { next, between } = await drawnWith([PARAGRAPH]);

    const gaps = between
      .slice(1)
      .map((line, at) => line.baseline - between[at].baseline);
    const wraps = gaps.length - 2;
    expect([gaps[0], ...gaps.slice(1, -1), gaps.at(-1)]).toEqual(
      [19.81, ...Array.from({ length: wraps }, () => 15.81), 19.81].map(
        (gap) => expect.closeTo(gap, 2) as number,
      ),
    );
    expect(next.baseline - (between.at(-1)?.baseline ?? 0)).toBeCloseTo(
      29.1,
      2,
    );
  });

  test("start where a paragraph would when there is none", async () => {
    const { heading, between } = await drawnWith([]);

    expect(between[0].left).toBeCloseTo(RESULT_LEFT, 2);
    expect(between[0].baseline - heading.baseline).toBeCloseTo(26.36, 2);
  });
});

test("draws a span's words in the semibold font, and those around it in the regular one", async () => {
  const text = "Lately in React, and more.";
  const span = [{ start: 10, end: 15 }];
  const pdf = await drawn(
    sheetWith({
      sections: [
        {
          kind: "paragraphs",
          heading: "Summary",
          paragraphs: [text],
          bullets: [text],
          bold: { paragraphs: [span], bullets: [span] },
        },
      ],
    }),
  );
  const fonts = await fontsOfPdf(pdf);
  const line = [
    ["Lately in", "IBMPlexSans"],
    ["React", "IBMPlexSans-SmBld"],
    [", and more.", "IBMPlexSans"],
  ];

  expect(
    fonts.slice(fonts.findIndex(([word]) => word === "SUMMARY") + 1),
  ).toEqual([...line, ...line]);
});
