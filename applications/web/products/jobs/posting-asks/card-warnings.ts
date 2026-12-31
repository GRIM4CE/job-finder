import type { PostingReadFields } from "@job-finder/database/posting-read-columns";
import {
  knockoutWarningsOf,
  type OwnerFacts,
} from "@job-finder/posting-reading/knockout-warnings";

// The texts of the red tags on a card. A job with no read in use has none.
export function cardWarningsOf(
  read: PostingReadFields | undefined,
  facts: OwnerFacts,
): readonly string[] {
  const { warnings } = knockoutWarningsOf(
    read?.knockouts ?? [],
    read?.check,
    facts,
  );
  return warnings.map((warning) => warning.text);
}
