import { readFileSync } from "node:fs";
import path from "node:path";
import { splitEmail } from "../split-email.ts";

const FIXTURE_FOLDER = path.join(
  import.meta.dirname,
  "..",
  "..",
  "test-fixtures",
  "alert-emails",
);

export function readAlertEmail(fileName: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(FIXTURE_FOLDER, fileName)));
}

export async function htmlOf(fileName: string): Promise<string> {
  const { html } = await splitEmail(readAlertEmail(fileName));
  if (html === undefined) {
    throw new Error(`${fileName} has no HTML part.`);
  }
  return html;
}
