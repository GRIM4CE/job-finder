import type { AskLabel } from "@job-finder/database/deep-read-queries";
import type { PostingReadFields } from "@job-finder/database/posting-read-columns";
import {
  matchTechnology,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";

export type CardTechnology = {
  readonly name: string;
  // A Critical or Required one that nothing in the bank covers.
  readonly isMissing: boolean;
};

// The labels a card shows, in its order.
const SHOWN_LABELS: readonly AskLabel[] = ["critical", "required", "preferred"];
const SHOWN_COUNT = 8;

// The technology tags on a card. With no bank none is known to be missing.
export function cardTechnologiesOf(
  technologies: PostingReadFields["technologies"],
  bankTechnologies: readonly string[] | undefined,
  rules: TechnologyRules,
): readonly CardTechnology[] {
  const isLacked = (name: string) =>
    bankTechnologies !== undefined &&
    matchTechnology(bankTechnologies, name, rules) !== "full";
  return SHOWN_LABELS.flatMap((shown) =>
    technologies
      .filter(({ label }) => label === shown)
      .map(({ name }) => ({ name, isMissing: isLacked(name) }))
      .filter(({ isMissing }) => !(isMissing && shown === "preferred")),
  ).slice(0, SHOWN_COUNT);
}
