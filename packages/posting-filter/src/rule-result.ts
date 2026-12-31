import type { FilterOutcome } from "@job-finder/database/filter-verdict-queries";

// The reason is one line a person can read.
export type RuleResult = {
  readonly outcome: FilterOutcome;
  readonly reason: string;
};
