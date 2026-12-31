import { keyText } from "./key-text.ts";

/** The key of a job: its company and title, normalized. The place is left out, so a repost in another city is the same role. */
export function canonicalKey(company: string, title: string): string {
  return `${keyText(company)}|${keyText(title)}`;
}
