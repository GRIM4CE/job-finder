import type { AskRow } from "@job-finder/database/deep-read-queries";

const CAPITALS_WORD = /^(?:ui|api|ai)(?=$|[\s-])/i;

// Saved names of duties and people skills are lowercase. A technology's name is
// shown as saved.
export function shownNameOf({
  name,
  kind,
}: Pick<AskRow, "name" | "kind">): string {
  if (kind === "technology") {
    return name;
  }
  return CAPITALS_WORD.test(name)
    ? name.replace(CAPITALS_WORD, (word) => word.toUpperCase())
    : `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}
