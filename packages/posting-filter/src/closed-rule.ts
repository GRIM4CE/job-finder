import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import type { RuleResult } from "./rule-result.ts";

// A listing that does not say passes: unknown never filters (record 0080).
export function checkClosed(details: ListingDetails): RuleResult {
  if (details.isOpen === false) {
    return {
      outcome: "filtered",
      reason: "The listing is closed or its page is gone.",
    };
  }
  return { outcome: "pass", reason: "The listing does not say it is closed." };
}
