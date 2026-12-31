import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { formatDollars } from "./format-money.ts";
import type { RuleResult } from "./rule-result.ts";

const US_DOLLARS = "USD";
// Hourly pay is compared as a full-time year (record 0080).
const HOURS_PER_YEAR = 2_080;

// Pay that is not shown, or is not in US dollars, passes, and so does a top
// equal to the minimum.
export function checkSalary(
  details: ListingDetails,
  profile: ProfileVersionRow | undefined,
): RuleResult {
  const minimumCents = profile?.minimum_salary_cents ?? undefined;
  if (minimumCents === undefined) {
    return { outcome: "pass", reason: "No minimum salary in the profile." };
  }
  const { salary } = details;
  if (salary === undefined) {
    return { outcome: "pass", reason: "No pay shown." };
  }
  if (salary.currency !== US_DOLLARS) {
    return {
      outcome: "pass",
      reason: `Pay is in ${salary.currency}, not US dollars.`,
    };
  }
  const topCents =
    salary.period === "hour"
      ? salary.maximumCents * HOURS_PER_YEAR
      : salary.maximumCents;
  const top = formatDollars(topCents);
  const minimum = formatDollars(minimumCents);
  if (topCents < minimumCents) {
    return {
      outcome: "filtered",
      reason: `Pay tops out at ${top} a year, below the minimum of ${minimum}.`,
    };
  }
  return {
    outcome: "pass",
    reason: `Pay tops out at ${top} a year, at or above the minimum of ${minimum}.`,
  };
}
