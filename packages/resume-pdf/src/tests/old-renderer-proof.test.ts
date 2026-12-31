// The PDF against the old renderer's, line for line, on two invented sheets
// (record 0144).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { makeResumePdf, type PdfInput } from "../make-resume-pdf.ts";
import { type PdfLine, readPdfLines } from "../read-pdf-lines.ts";

const FIXTURES = path.join(import.meta.dirname, "../../fixtures");
const TOLERANCE = 0.01;
const SKILLS = "SKILLS";
const EDUCATION = "EDUCATION & ADDITIONAL EXPERIENCE";

function fixture(fileName: string): Buffer {
  return readFileSync(path.join(FIXTURES, fileName));
}

function isSame(line: PdfLine, old: PdfLine | undefined): boolean {
  return (
    old !== undefined &&
    line.text === old.text &&
    line.page === old.page &&
    Math.abs(line.left - old.left) <= TOLERANCE &&
    Math.abs(line.baseline - old.baseline) <= TOLERANCE &&
    Math.abs(line.size - old.size) <= TOLERANCE
  );
}

// Each line that differs, with the old one at its place.
function differences(lines: readonly PdfLine[], old: readonly PdfLine[]) {
  const length = Math.max(lines.length, old.length);
  return Array.from({ length }, (_, index) => ({
    line: lines[index],
    old: old[index],
  })).filter(({ line, old }) => line === undefined || !isSame(line, old));
}

// From the first line to the Skills heading.
function toSkills(lines: readonly PdfLine[]): readonly PdfLine[] {
  return lines.slice(0, lines.findIndex((line) => line.text === SKILLS) + 1);
}

// The education section, each baseline measured from its own heading's.
function education(lines: readonly PdfLine[]): readonly PdfLine[] {
  const section = lines.slice(
    lines.findIndex((line) => line.text === EDUCATION),
  );
  const top = section[0]?.baseline ?? 0;
  return section.map((line) => ({ ...line, baseline: line.baseline - top }));
}

describe.each([
  ["plain", 2],
  ["long", 3],
])("the %s sheet", (name, pageCount) => {
  test("matches the old renderer's PDF line for line", async () => {
    const input = JSON.parse(String(fixture(`${name}-sheet.json`))) as PdfInput;
    const old = await readPdfLines(fixture(`old-renderer-${name}.pdf`));

    const result = await makeResumePdf(input);
    if (result.kind !== "made") {
      throw new Error("No PDF was made.");
    }
    const made = await readPdfLines(result.pdf);

    expect([result.pageCount, made.pageCount, old.pageCount]).toEqual([
      pageCount,
      pageCount,
      pageCount,
    ]);
    expect(toSkills(made.lines).length).toBeGreaterThan(1);
    expect(differences(toSkills(made.lines), toSkills(old.lines))).toEqual([]);
    expect(education(made.lines).length).toBeGreaterThan(1);
    expect(differences(education(made.lines), education(old.lines))).toEqual(
      [],
    );
  });
});
