import type { PostingReadFields } from "@job-finder/database/posting-read-columns";
import { type CardTechnology, cardTechnologiesOf } from "./card-technologies";
import { cardWarningsOf } from "./card-warnings";
import type { PageFacts } from "./owner-facts";

// The two lists of tags on a card, both from the read in use.
export type CardTags = {
  readonly technologies: readonly CardTechnology[];
  readonly warnings: readonly string[];
};

export function cardTagsOf(
  read: PostingReadFields | undefined,
  facts: PageFacts,
): CardTags {
  return {
    technologies: cardTechnologiesOf(
      read?.technologies ?? [],
      facts.technologies,
      facts.rules,
    ),
    warnings: cardWarningsOf(read, facts),
  };
}
