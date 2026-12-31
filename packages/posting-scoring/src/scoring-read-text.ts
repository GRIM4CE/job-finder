import { neutralizeTags } from "@job-finder/anthropic-client/prompt-tags";

// The tags that hold untrusted text in the score's prompt (record 0004).
export const WRAPPER_TAGS = ["profile", "posting", "read"];

// What the read found in the posting, for the score (record 0131). Every entry
// is the model's words from the posting, so it is untrusted.
export type ScoringRead = {
  // The Critical technologies first.
  readonly required: readonly string[];
  readonly preferred: readonly string[];
  readonly mentioned: readonly string[];
  readonly mustHave: readonly string[];
  readonly notSettled: readonly string[];
  readonly settled: readonly string[];
};

function line(
  label: string,
  items: readonly string[],
  separator: string,
  noItems: string,
): string {
  return `${label}: ${items.length === 0 ? noItems : items.join(separator)}`;
}

export function scoringReadText(read: ScoringRead): string {
  const lines = [
    line("Required technologies", read.required, ", ", "none"),
    line("Preferred technologies", read.preferred, ", ", "none"),
    line("Only mentioned", read.mentioned, ", ", "none"),
    line("Must have", read.mustHave, "; ", "nothing stated"),
    line("Not settled", read.notSettled, "; ", "nothing"),
    line("Settled", read.settled, "; ", "nothing"),
  ].join("\n");
  return `<read>\n${neutralizeTags(lines, WRAPPER_TAGS)}\n</read>`;
}
