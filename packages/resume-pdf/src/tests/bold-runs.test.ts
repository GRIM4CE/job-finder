import { describe, expect, test } from "vitest";
import { drawRuns, runsOf, textOf, widthOfRuns } from "../bold-runs.ts";
import { STYLES, TEXT_WIDTH } from "../layout-measures.ts";
import { drawResumePdf } from "../resume-pdf-layout.ts";
import { newPage } from "./pdf-drawing.ts";
import { fontsOfPdf } from "./pdf-fonts.ts";

const TEXT = "Lately in React,  and TypeScript.";
const SPANS = [
  { start: 10, end: 15 },
  { start: 22, end: 32 },
];
const bold = (text: string) => ({ text, isBold: true });
const regular = (text: string) => ({ text, isBold: false });

describe("runsOf", () => {
  test("cuts at each end of a span, so the comma after one is regular", () => {
    expect(runsOf(TEXT, SPANS, 0, TEXT.length)).toEqual([
      regular("Lately in "),
      bold("React"),
      regular(", and "),
      bold("TypeScript"),
      regular("."),
    ]);
  });

  test("keeps the part of a span that is inside the places asked for", () => {
    expect(runsOf(TEXT, SPANS, 13, 26)).toEqual([
      bold("ct"),
      regular(", and "),
      bold("Type"),
    ]);
  });

  test("gives a text with no span as one run, one space for any white space", () => {
    const runs = runsOf("Built\u00a0 the\nforms.", [], 0, 18);

    expect(runs).toEqual([regular("Built the forms.")]);
    expect(textOf(runs)).toBe("Built the forms.");
  });
});

describe("drawn runs", () => {
  const runs = runsOf(TEXT, SPANS, 0, TEXT.length);

  test("are measured and drawn in the semibold font where bold", async () => {
    const page = newPage();
    const widths = runs.map(({ text, isBold }) =>
      page.widthOf(
        text,
        isBold
          ? { ...STYLES.body, font: "ibm-plex-sans-semi-bold" }
          : STYLES.body,
      ),
    );

    expect(widthOfRuns(runs, STYLES.body, page)).toBeCloseTo(
      widths.reduce((sum, width) => sum + width),
      6,
    );
    drawRuns(runs, STYLES.body, 72, page);
    expect(await fontsOfPdf(await page.end())).toEqual([
      ["Lately in", "IBMPlexSans"],
      ["React", "IBMPlexSans-SmBld"],
      [", and", "IBMPlexSans"],
      ["TypeScript", "IBMPlexSans-SmBld"],
      [".", "IBMPlexSans"],
    ]);
  });

  // It fits the line in the regular font alone.
  test("wrap a line by the width its bold words have", async () => {
    const page = newPage();
    const semibold = {
      ...STYLES.body,
      font: "ibm-plex-sans-semi-bold",
    } as const;
    let text = "made ".repeat(15) + "made";
    while (page.widthOf(text, semibold) <= TEXT_WIDTH) {
      text = `${text}l`;
    }
    expect(page.widthOf(text, STYLES.body)).toBeLessThanOrEqual(TEXT_WIDTH);
    const linesWith = async (spans: { start: number; end: number }[]) => {
      const result = await drawResumePdf({
        createdAt: "2026-01-15T12:00:00.000Z",
        sheet: {
          name: undefined,
          title: undefined,
          contacts: [],
          sections: [
            {
              kind: "paragraphs",
              heading: "Summary",
              paragraphs: [text],
              bold: { paragraphs: [spans], bullets: [] },
            },
          ],
        },
      });
      return result.kind === "made" ? result.layout.sections : undefined;
    };

    expect(await linesWith([])).toMatchObject([{ paragraphs: [[text]] }]);
    // The last word alone does not fit, and takes the one before it along.
    const cut = text.lastIndexOf(" ", text.lastIndexOf(" ") - 1);
    expect(await linesWith([{ start: 0, end: text.length }])).toMatchObject([
      {
        paragraphs: [[text.slice(0, cut), text.slice(cut + 1)]],
      },
    ]);
  });
});
