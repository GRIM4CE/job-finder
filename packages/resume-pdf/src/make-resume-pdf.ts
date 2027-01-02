import { execFile } from "node:child_process";
import path from "node:path";
import type { ResumeLayout } from "@job-finder/database/resume-layout-queries";
import type { ResumeSheet } from "@job-finder/resume-building/resume-sheet";

export type WidePart = "name" | "title" | "contact" | "role" | "company";

// Why no PDF can be made of this input, however often it is tried. A mismatch's
// place is where the PDF read back differently, never its words.
export type PdfStop =
  | { readonly reason: "missing_font" }
  | { readonly reason: "line_too_wide"; readonly part: WidePart }
  | { readonly reason: "mismatch"; readonly place: string };

export type PdfInput = {
  readonly sheet: ResumeSheet;
  // The resume row's, which becomes the PDF's creation date.
  readonly createdAt: string;
};

export type PdfResult =
  | {
      readonly kind: "made";
      readonly pdf: Uint8Array;
      readonly pageCount: number;
      readonly layout: ResumeLayout;
      // How many of the layout's lines lie in the first page's top third.
      readonly topThirdLines: number;
    }
  | { readonly kind: "stopped"; readonly stop: PdfStop };

const TIME_LIMIT_MILLISECONDS = 30_000;
const COMMAND = path.join(import.meta.dirname, "pdf-command.ts");

// The command's two ends: code 0 with a made PDF, its bytes in base64, and
// code 1 with a stop. Anything else is a failure.
function resultOf(exitCode: unknown, output: string): PdfResult {
  type Made = Extract<PdfResult, { kind: "made" }>;
  const result = JSON.parse(output) as
    (Omit<Made, "pdf"> & { pdf: string }) | { kind: "stopped"; stop: PdfStop };
  if (exitCode === 0 && result.kind === "made") {
    return { ...result, pdf: Buffer.from(result.pdf, "base64") };
  }
  if (exitCode === 1 && result.kind === "stopped") {
    return result;
  }
  throw new Error(
    `Exit code ${String(exitCode)} does not fit what it printed.`,
  );
}

// Draws the PDF in a command of its own, so that nothing stays in memory
// between builds. Throws when the command does not answer with a result.
export function makeResumePdf(input: PdfInput): Promise<PdfResult> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [COMMAND],
      { timeout: TIME_LIMIT_MILLISECONDS },
      (error, output) => {
        try {
          // A command that was stopped has no code, and no result counts.
          resolve(resultOf(error === null ? 0 : error.code, output));
        } catch (cause) {
          reject(
            new Error("The PDF command gave no result.", {
              cause: error ?? cause,
            }),
          );
        }
      },
    );
    // A command that ends before it has read its input is reported above.
    child.stdin?.on("error", () => {});
    child.stdin?.end(JSON.stringify(input));
  });
}
