// The command, as a build runs it. What the command is given to import changes
// what it can read and what it does.
import { afterEach, describe, expect, test, vi } from "vitest";
import { makeResumePdf, type PdfInput } from "../make-resume-pdf.ts";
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
