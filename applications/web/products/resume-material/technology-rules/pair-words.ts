import type { TechnologyPairRow } from "@job-finder/database/technology-rule-queries";
import type { RuleRow } from "./rule-rows";

// What a pair's row says around its two names.
export function pairRowOf({
  id,
  technology,
  counts_for,
  strength,
  is_both_ways,
}: TechnologyPairRow): RuleRow {
  const names = { id, first: technology, second: counts_for };
  if (strength === "proof") {
    return { ...names, between: "proves" };
  }
  return is_both_ways === 1
    ? { ...names, between: "and", after: "both ways" }
    : { ...names, between: "comes close to" };
}
