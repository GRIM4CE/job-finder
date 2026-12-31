// The lines that notes put under the summary and the skills. No database.
import type { JobGroup } from "@job-finder/database/deep-read-queries";
import type {
  BuiltResumeAsk,
  ResumeOpening,
} from "@job-finder/database/resume-queries";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import { compareAsks } from "@job-finder/resume-building/bullet-wording";
import { listedNames } from "./bullet-notes.ts";

const GROUP_WORDS: Readonly<Record<JobGroup, string>> = {
  senior_frontend: "senior frontend jobs",
  staff_frontend: "staff frontend jobs",
  design_systems_and_platform: "design systems and platform jobs",
  full_stack: "full-stack jobs",
  product_and_growth: "product and growth jobs",
};
const NO_GROUP_LINE =
  "The first opening in the bank, because none is for this kind of job.";
const LED_NAMES = { react: "React", vue: "Vue" } as const;

// Why the opening names the framework it does. Undefined when the posting's
// lead does not explain it.
function frameworkPartOf({
  frameworkLead,
  frameworks,
}: ResumeOpening): string | undefined {
  if (frameworkLead === "react" || frameworkLead === "vue") {
    const led = LED_NAMES[frameworkLead];
    return frameworks.includes(led)
      ? `with ${led} because the posting leads with it`
      : undefined;
  }
  if (frameworkLead !== "both" || frameworks.length === 0) {
    return undefined;
  }
  return frameworks.length > 1
    ? "with Vue and React because the posting asks for both"
    : `with ${frameworks[0]} because the posting asks for it`;
}

// Undefined for a summary with no opening.
export function openingLineOf(
  opening: ResumeOpening | undefined,
): string | undefined {
  if (opening === undefined) {
    return undefined;
  }
  if (opening.jobGroup === null) {
    return NO_GROUP_LINE;
  }
  const part = frameworkPartOf(opening);
  const start = `The opening for ${GROUP_WORDS[opening.jobGroup]}`;
  return part === undefined ? `${start}.` : `${start}, ${part}.`;
}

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
