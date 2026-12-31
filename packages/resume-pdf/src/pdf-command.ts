// The command of one PDF: a PdfInput as JSON on standard input, a PdfResult as
// JSON on standard output, and exit code 1 for a stop.
import { text } from "node:stream/consumers";
import type { PdfInput } from "./make-resume-pdf.ts";
import { runPdfCommand } from "./run-pdf-command.ts";

const input = JSON.parse(await text(process.stdin)) as PdfInput;
const { result, exitCode } = await runPdfCommand(input);
const printed =
  result.kind === "made"
    ? { ...result, pdf: Buffer.from(result.pdf).toString("base64") }
    : result;
process.stdout.write(JSON.stringify(printed));
process.exitCode = exitCode;
