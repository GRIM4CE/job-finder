// The check of a PDF against its sheet, and the command that runs it.
import type { ResumeSheet } from "@job-finder/resume-building/resume-sheet";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { makeResumePdf, type PdfInput } from "../make-resume-pdf.ts";
import { checkPdfText } from "../pdf-check.ts";
import { type PdfLine, readPdfLines } from "../read-pdf-lines.ts";
import { drawResumePdf } from "../resume-pdf-layout.ts";
import { runPdfCommand } from "../run-pdf-command.ts";

const CREATED_AT = "2026-01-15T12:00:00.000Z";
const CONTACTS = [
  "Springfield, IL",
  "sample.person@example.com",
  "example.com",
];

const WRAPPED =
  "Built the listening screen's queue so that a slow network no longer blocks the first song, and kept it that way through two redesigns.";
const SECOND = "Led a component library that four teams build on.";
const LAST = "Cut page weight by 40% by splitting bundles.";

function sheetWith(
  bullets: readonly string[] = [WRAPPED, SECOND, LAST],
  summary = "Builds UI.",
): ResumeSheet {
  return {
    name: "Sample Person",
    title: "Senior Frontend Engineer",
    contacts: CONTACTS,
    sections: [
      { kind: "paragraphs", heading: "Summary", paragraphs: [summary] },
      {
        kind: "entries",
        heading: "Professional experience",
        entries: [
          {
            heading: "Senior UI Engineer",
            dates: "March 2022 – Present",
            company: "Lumen Audio, Springfield, IL",
            description: "At Lumen Audio I own the listening screens.",
            lines: bullets.map((text, index) => ({
              bankBulletId: index + 1,
              text,
            })),
          },
        ],
      },
      {
        kind: "skills",
        heading: "Skills",
        lines: [{ label: "Tools:", names: "Git, Vite" }],
      },
      {
        kind: "roles",
        heading: "Earlier experience",
        lines: [{ label: "Designer,", names: "Harbor Print" }],
      },
    ],
  };
}

async function linesOf(sheet: ResumeSheet): Promise<readonly PdfLine[]> {
  const result = await drawResumePdf({ sheet, createdAt: CREATED_AT });
  if (result.kind !== "made") {
    throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
  }
  const read = await readPdfLines(result.pdf);
  return read.lines;
}

describe.each([
  ["plain", 2],
  ["long", 3],
])("the %s sheet, drawn by the command", (name, pageCount) => {
  test("is made, with the page count that was read", async () => {
    const file = path.join(
      import.meta.dirname,
      `../../fixtures/${name}-sheet.json`,
    );
    const input = JSON.parse(String(readFileSync(file))) as PdfInput;

    const result = await makeResumePdf(input);

    if (result.kind !== "made") {
      throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
    }
    const read = await readPdfLines(result.pdf);
    expect([result.pageCount, read.pageCount]).toEqual([pageCount, pageCount]);
  });
});

describe("checkPdfText", () => {
  let lines: readonly PdfLine[];

  beforeAll(async () => {
    lines = await linesOf(sheetWith());
  });

  test("gives undefined for the lines of the sheet's own PDF", () => {
    expect(checkPdfText(sheetWith(), lines)).toBeUndefined();
  });

  test("gives the place of a bullet whose wording differs", () => {
    const changed = SECOND.replace("four", "five");

    expect(checkPdfText(sheetWith([WRAPPED, changed, LAST]), lines)).toBe(
      "bullet 2 of entry 1 of section 2",
    );
  });

  test("gives the place of a bullet the sheet holds and the PDF does not", () => {
    const sheet = sheetWith([WRAPPED, "Ran the release.", SECOND, LAST]);

    expect(checkPdfText(sheet, lines)).toBe("bullet 2 of entry 1 of section 2");
  });

  test("gives the place of the part after a bullet the sheet does not hold", () => {
    const sheet = sheetWith([WRAPPED, SECOND]);

    expect(checkPdfText(sheet, lines)).toBe("the heading of section 3");
  });

  test("gives the place of an earlier role whose company differs", () => {
    const sheet = sheetWith();
    const sections = sheet.sections.map((section) =>
      section.kind === "roles"
        ? { ...section, lines: [{ label: "Designer,", names: "Lumen Audio" }] }
        : section,
    );

    expect(checkPdfText({ ...sheet, sections }, lines)).toBe("earlier role 1");
  });

  test("gives the place of the first of two bullets in the other order", () => {
    const sheet = sheetWith([SECOND, WRAPPED, LAST]);

    expect(checkPdfText(sheet, lines)).toBe("bullet 1 of entry 1 of section 2");
  });

  test("matches a wrapped line, a heading in capitals and a line of three contacts", () => {
    const texts = lines.map(({ text }) => text);

    expect(texts).not.toContain(WRAPPED);
    expect(texts).toContain("PROFESSIONAL EXPERIENCE");
    expect(texts).toContain(CONTACTS.join(" • "));
    expect(checkPdfText(sheetWith(), lines)).toBeUndefined();
  });

  test("matches the characters the reader can give in another form", async () => {
    const sheet = sheetWith(
      [WRAPPED],
      "Cut a query to 40 µs with a ﬁle cache.",
    );

    expect(checkPdfText(sheet, await linesOf(sheet))).toBeUndefined();
  });
});

describe("checkPdfText with result lines", () => {
  const FEED = "Doubled conversion on a song page.";
  const PORTAL = "Replaced the agent portal in six weeks.";
  const withResults = (bullets: readonly string[]): ResumeSheet => ({
    ...sheetWith(),
    sections: sheetWith().sections.map((section) =>
      section.kind === "paragraphs" ? { ...section, bullets } : section,
    ),
  });
  let lines: readonly PdfLine[];

  beforeAll(async () => {
    lines = await linesOf(withResults([FEED, PORTAL]));
  });

  test("gives undefined for a PDF that matches", () => {
    expect(checkPdfText(withResults([FEED, PORTAL]), lines)).toBeUndefined();
  });

  test.each([
    ["lacks a word", [FEED, PORTAL.replace("six", "all six")], 2],
    ["has its lines out of order", [PORTAL, FEED], 1],
  ])("stops a PDF whose result line %s", (_, bullets, at) => {
    expect(checkPdfText(withResults(bullets), lines)).toBe(
      `result line ${String(at)} of section 1`,
    );
  });
});

describe("the command", () => {
  const input: PdfInput = { sheet: sheetWith(), createdAt: CREATED_AT };
  const PLACE = "bullet 1 of entry 1 of section 2";

  test("stops with the place its check gives, and ends with code 1", async () => {
    const end = await runPdfCommand(input, {
      read: readPdfLines,
      check: () => PLACE,
    });

    expect(end).toEqual({
      result: { kind: "stopped", stop: { reason: "mismatch", place: PLACE } },
      exitCode: 1,
    });
  });

  test("stops at the page count when it reads another than it drew", async () => {
    const end = await runPdfCommand(input, {
      read: async (pdf) => ({ ...(await readPdfLines(pdf)), pageCount: 2 }),
      check: checkPdfText,
    });

    expect(end).toEqual({
      result: {
        kind: "stopped",
        stop: { reason: "mismatch", place: "the page count" },
      },
      exitCode: 1,
    });
  });
});
