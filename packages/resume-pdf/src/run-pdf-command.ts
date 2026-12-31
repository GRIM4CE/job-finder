// What the command does with one input: draws the PDF, reads it back, checks it
// and says how it ends (records 0144 and 0146).
import type { PdfInput, PdfResult } from "./make-resume-pdf.ts";
import { checkPdfText } from "./pdf-check.ts";
import { readPdfLines } from "./read-pdf-lines.ts";
import { drawResumePdf } from "./resume-pdf-layout.ts";

export type ReadBack = {
  readonly read: typeof readPdfLines;
  readonly check: typeof checkPdfText;
};

export type CommandEnd = {
  readonly result: PdfResult;
  readonly exitCode: 0 | 1;
};

// The PDF as drawn, or a mismatch. A made one's page count is the one read.
async function checkedResultOf(
  { sheet }: PdfInput,
  drawn: PdfResult,
  { read, check }: ReadBack,
): Promise<PdfResult> {
  if (drawn.kind === "stopped") {
    return drawn;
  }
  const { pageCount, lines } = await read(drawn.pdf);
  const place =
    check(sheet, lines) ??
    (pageCount === drawn.pageCount ? undefined : "the page count");
  return place === undefined
    ? { ...drawn, pageCount }
    : { kind: "stopped", stop: { reason: "mismatch", place } };
}

export async function runPdfCommand(
  input: PdfInput,
  readBack: ReadBack = { read: readPdfLines, check: checkPdfText },
): Promise<CommandEnd> {
  const drawn = await drawResumePdf(input);
  const result = await checkedResultOf(input, drawn, readBack);
  return { result, exitCode: result.kind === "made" ? 0 : 1 };
}
