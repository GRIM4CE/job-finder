import { keyText } from "@job-finder/utilities/key-text";

// The place is left out, so a repost in another city is the same role.
export function canonicalKey(company: string, title: string): string {
  return `${keyText(company)}|${keyText(title)}`;
}
