import type { JobBoard } from "@job-finder/database/board-job-queries";
import { isFilled } from "@job-finder/utilities/text-checks";
import { elapsedTimeText } from "@job-finder/utilities/time-formatting";
import { boardName } from "./alert-site";

const NO_LOCATION_TEXT = "Location not stated";

// The job's page gives no location, so its card names the company alone.
export function companyLineText(
  company: string,
  location: string | null | undefined,
  industry?: string | null,
): string {
  if (location === undefined) {
    return company;
  }
  const place =
    location === null || location === "" ? NO_LOCATION_TEXT : location;
  const hasIndustry =
    industry !== undefined && industry !== null && industry !== "";
  return hasIndustry
    ? `${company}, ${industry}, ${place}`
    : `${company}, ${place}`;
}

// For an agency, the posting page's industry is the agency's own, not the
// hiring company's, so it is left out.
export function shownIndustry(
  companyLabel: string | null | undefined,
  industry: string | null | undefined,
  isAgency: boolean,
): string | undefined {
  if (isFilled(companyLabel)) {
    return companyLabel;
  }
  return !isAgency && isFilled(industry) ? industry : undefined;
}

// A board is named on the link that goes to it. linkBoard is null for any
// other link.
export function postingLinkText(linkBoard?: JobBoard | null): string {
  const name = boardName(linkBoard);
  return name === undefined ? "Posting link" : `View on ${name}`;
}

// A screen reader lists links by name, so each posting link's name has its job.
export function postingLinkName(
  title: string,
  company: string,
  linkBoard?: JobBoard | null,
): string {
  return `${postingLinkText(linkBoard)}: ${title} at ${company} (opens in a new tab)`;
}

// The posted time once the listing gave one, else when the alert came.
export function postingTimeRow(
  posting: {
    readonly first_seen_at: string;
    readonly posted_at: string | null;
  },
  now: Date,
  timeZone: string,
): { readonly name: "Posted" | "Seen"; readonly text: string } {
  return posting.posted_at === null
    ? {
        name: "Seen",
        text: elapsedTimeText(posting.first_seen_at, now, timeZone),
      }
    : {
        name: "Posted",
        text: elapsedTimeText(posting.posted_at, now, timeZone),
      };
}

export function postingTimeText(
  posting: {
    readonly first_seen_at: string;
    readonly posted_at: string | null;
  },
  now: Date,
  timeZone: string,
): string {
  const { name, text } = postingTimeRow(posting, now, timeZone);
  return `${name} ${text}`;
}
