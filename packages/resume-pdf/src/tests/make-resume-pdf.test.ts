// The command, as a build runs it. What the command is given to import changes
// what it can read and what it does.
import type {
  ResumeSheet,
  SheetSection,
} from "@job-finder/resume-building/resume-sheet";
import { afterEach, describe, expect, test, vi } from "vitest";
import { makeResumePdf, type PdfInput } from "../make-resume-pdf.ts";
import { checkPdfText } from "../pdf-check.ts";
import { readPdfLines } from "../read-pdf-lines.ts";

const INPUT: PdfInput = {
  sheet: {
    name: "Sample Person",
    title: "Senior Frontend Engineer",
    contacts: ["Springfield, IL", "sample.person@example.com"],
    sections: [
      { kind: "paragraphs", heading: "Summary", paragraphs: ["Builds UI."] },
    ],
  },
  createdAt: "2026-01-15T12:00:00.000Z",
};

const UNREADABLE_FONT = `
  import fs from "node:fs";
  import { syncBuiltinESMExports } from "node:module";
  const read = fs.readFileSync;
  fs.readFileSync = (file, ...rest) => {
    if (String(file).endsWith("outfit-bold.ttf")) {
      throw new Error("The font cannot be read.");
    }
    return read(file, ...rest);
  };
  syncBuiltinESMExports();
`;

function importFirst(code: string): void {
  const address = `data:text/javascript,${encodeURIComponent(code)}`;
  vi.stubEnv("NODE_OPTIONS", `--import=${address}`);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("makeResumePdf", () => {
  test("gives the PDF and its page count", async () => {
    const result = await makeResumePdf(INPUT);

    if (result.kind !== "made") {
      throw new Error("No PDF was made.");
    }
    expect(Buffer.from(result.pdf).toString("latin1", 0, 4)).toBe("%PDF");
    expect(result.pageCount).toBe(1);
    const { lines } = await readPdfLines(result.pdf);
    expect(lines[0]?.text).toBe("Sample Person");
  });

  test("gives the layout the command printed", async () => {
    const layout = {
      name: 0.9,
      sections: [{ kind: "paragraphs", paragraphs: [["Builds", "UI."]] }],
    };
    const printed = { kind: "made", pdf: "", pageCount: 1, layout };
    importFirst(
      `process.stdout.write(${JSON.stringify(JSON.stringify(printed))});
       process.exit(0);`,
    );

    expect(await makeResumePdf(INPUT)).toMatchObject({ layout });
  });

  test("gives the layout of the lines it drew", async () => {
    expect(await makeResumePdf(INPUT)).toMatchObject({
      layout: {
        sections: [{ kind: "paragraphs", paragraphs: [["Builds UI."]] }],
      },
    });
  });

  test("gives how many of its lines lie in the top third", async () => {
    // The paragraphs' baselines are about 213, 233, 253 and 272 points down.
    const paragraphs = ["One.", "Two.", "Three.", "Four."];
    const section = { kind: "paragraphs", heading: "Summary" } as const;
    const sheet = { ...INPUT.sheet, sections: [{ ...section, paragraphs }] };

    expect(await makeResumePdf({ ...INPUT, sheet })).toMatchObject({
      topThirdLines: 3,
    });
  });

  const LONG =
    "Builds the screens that people read without any help, and keeps each of them fast as the product grows over many years of work.";
  const summaryWith = (
    facts: Partial<Extract<SheetSection, { kind: "paragraphs" }>>,
  ): ResumeSheet => ({
    ...INPUT.sheet,
    sections: [
      {
        kind: "paragraphs",
        heading: "Summary",
        paragraphs: [LONG, "Lately in React, and TypeScript."],
        bullets: [LONG, "Replaced the portal."],
        ...facts,
      },
    ],
  });

  async function linesOf(sheet: ResumeSheet) {
    const result = await makeResumePdf({ ...INPUT, sheet });
    if (result.kind !== "made") {
      throw new Error("No PDF was made.");
    }
    const { lines } = await readPdfLines(result.pdf);
    return lines;
  }

  test("passes the check with a comma right after a bold word", async () => {
    const spans = [
      { start: 10, end: 15 },
      { start: 21, end: 31 },
    ];
    const sheet = summaryWith({
      bold: {
        paragraphs: [[{ start: 0, end: 6 }], spans],
        bullets: [[{ start: 11, end: 18 }], []],
      },
    });
    const lines = await linesOf(sheet);

    expect(lines.map(({ text }) => text)).toContain("React, and");
    expect(checkPdfText(sheet, lines)).toBeUndefined();
  });

  // Read from the renderer as it was before bold.
  test("gives a sheet with no span the lines it gave before bold", async () => {
    const lines = await linesOf(
      summaryWith({ paragraphs: [LONG, "Builds UI."] }),
    );

    expect(
      lines.map(({ text, left, baseline }) => [
        text,
        Number(left.toFixed(2)),
        Number(baseline.toFixed(2)),
      ]),
    ).toEqual([
      ["Sample Person", 72, 98],
      ["Senior Frontend Engineer", 72, 128.18],
      ["Springfield, IL • sample.person@example.com", 72, 148.8],
      ["SUMMARY", 72, 186.57],
      [
        "Builds the screens that people read without any help, and keeps each of them fast as the product grows over",
        72,
        212.93,
      ],
      ["many years of work.", 72, 228.74],
      ["Builds UI.", 72, 248.54],
      [
        "Builds the screens that people read without any help, and keeps each of them fast as the product grows",
        97.5,
        268.35,
      ],
      ["over many years of work.", 97.5, 284.16],
      ["Replaced the portal.", 97.5, 303.97],
    ]);
  });

  test("gives the stop of a line that is too wide", async () => {
    const sheet = { ...INPUT.sheet, name: "Sample Person ".repeat(12) };

    expect(await makeResumePdf({ ...INPUT, sheet })).toEqual({
      kind: "stopped",
      stop: { reason: "line_too_wide", part: "name" },
    });
  });

  test("gives the stop missing_font when a font file cannot be read", async () => {
    importFirst(UNREADABLE_FONT);

    expect(await makeResumePdf(INPUT)).toEqual({
      kind: "stopped",
      stop: { reason: "missing_font" },
    });
  });

  test.each([
    ["crashes", "process.stdin.on('data', () => process.exit(1));"],
    ["prints something else", "process.stdout.write('hello');"],
    ["is ended", "process.kill(process.pid, 'SIGTERM');"],
  ])("throws when the command %s", async (_case, code) => {
    importFirst(code);

    await expect(makeResumePdf(INPUT)).rejects.toThrow(
      "The PDF command gave no result.",
    );
  });
});
