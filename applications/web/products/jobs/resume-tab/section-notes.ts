// The line that notes put under the skills. No database.
import type { BuiltResumeAsk } from "@job-finder/database/resume-queries";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import { compareAsks } from "@job-finder/resume-building/bullet-wording";
import { listedNames } from "@job-finder/utilities/sentence-words";

// The asks that only the skills section answers, the heaviest first.
export function skillsLineOf(
  asks: readonly BuiltResumeAsk[],
): string | undefined {
  const names = asks
    .filter(({ coverage }) => coverage === "skills_only")
    .toSorted(compareAsks)
    .map(shownNameOf);
  if (names.length === 0) {
    return undefined;
  }
  const [verb, pronoun] = names.length > 1 ? ["are", "them"] : ["is", "it"];
  return `${listedNames(names)} ${verb} only here. No bullet on the page proves ${pronoun}.`;
}
