import type { Database } from "@job-finder/database/database-connection";
import {
  knockoutsOf,
  type PostingRead,
} from "@job-finder/database/deep-read-queries";
import { checkOf } from "@job-finder/database/knockout-check-queries";
import { knockoutWarningsOf } from "@job-finder/posting-reading/knockout-warnings";
import { cardTechnologiesOf } from "./card-technologies";
import { readOwnerFacts } from "./owner-facts";
import type { CardTags } from "./card-tags";

// What the read in use shows beside the bank. Undefined with no read in use,
// and then the bank is not read.
export function comparedWithBank(
  database: Database,
  read: PostingRead | undefined,
) {
  if (read?.latest.state !== "done") {
    return undefined;
  }
  const facts = readOwnerFacts(database, new Date());
  return {
    conditions: knockoutWarningsOf(
      knockoutsOf(read.latest),
      checkOf(database, read.latest),
      facts,
    ),
    technologies: cardTechnologiesOf(
      read.asks.filter((ask) => ask.kind === "technology"),
      facts.technologies,
      facts.rules,
    ),
    // For a caller that compares more, so that the pairs are read once.
    rules: facts.rules,
  };
}

// The tags of the card at the top of a job's page and of its replace page.
export function headerTagsOf(
  compared: ReturnType<typeof comparedWithBank>,
): CardTags {
  return {
    technologies: compared?.technologies ?? [],
    warnings: (compared?.conditions.warnings ?? []).map(
      (warning) => warning.text,
    ),
  };
}
