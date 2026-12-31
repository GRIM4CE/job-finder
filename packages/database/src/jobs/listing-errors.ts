// The texts the worker stores as a listing's last_error and the Unverified card
// recognizes. Any other stored text is shown as "The page could not be read."

export const OVER_BUDGET_SKIP_MESSAGE = "Skipped: over the model budget.";

export const NO_LISTING_MESSAGE = "Claude found no job listing on the page.";

export const NO_ADDRESS_MESSAGE = "The posting has no web address to read.";

// Stored for a link the owner gave. The replace page knows this one alone: every
// other failure of a link reads the same there.
export const NO_DESCRIPTION_MESSAGE = "The page had no description.";

export const PAGE_GONE_MESSAGE = "The page is gone.";

export const JOB_DECIDED_MESSAGE = "The job was saved or dismissed.";

export const SITE_ANSWERED_PREFIX = "The site answered ";

export function siteAnsweredMessage(status: number): string {
  return `${SITE_ANSWERED_PREFIX}${String(status)}.`;
}
