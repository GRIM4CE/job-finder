import type { Database } from "@job-finder/database/database-connection";
import { bankTechnologiesOf } from "@job-finder/posting-reading/bank-coverage";
import {
  type OwnerFacts,
  ownerFactsOf,
} from "@job-finder/posting-reading/knockout-warnings";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import {
  readTechnologyRules,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";

export type PageFacts = OwnerFacts & {
  // Undefined with no bank.
  readonly technologies: readonly string[] | undefined;
  // What the owner's pairs and swaps count for them.
  readonly rules: TechnologyRules;
};

// From the newest copy of the bank, and the pairs and swaps as they are, so a
// change counts at once.
export function readOwnerFacts(database: Database, now: Date): PageFacts {
  const bank = readNewestBank(database);
  return {
    ...ownerFactsOf(bank, now),
    technologies: bank === undefined ? undefined : bankTechnologiesOf(bank),
    rules: readTechnologyRules(database),
  };
}
