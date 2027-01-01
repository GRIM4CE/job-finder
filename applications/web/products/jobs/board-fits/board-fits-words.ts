import type { BoardFitRow } from "@job-finder/database/board-fit-queries";
import { isWebAddress } from "@job-finder/utilities/web-address";
import { howLongAgoText } from "../company-jobs/company-jobs-words";
import type { GivenListing } from "../replace-posting/replace-forms";

// Rows are kept only when more than one fits, and five at most.
const COUNT_WORDS: Readonly<Record<number, string>> = {
  2: "Two",
  3: "Three",
  4: "Four",
  5: "Five",
};
const FAILED_LINE = "That job could not be read.";

export type BoardFitEntry = {
  readonly id: number;
  readonly title: string;
  // Undefined for an address that is not the web's.
  readonly href: string | undefined;
  // Undefined for a row with no place and no time.
  readonly line: string | undefined;
  // This row's link is being read.
  readonly isBusy: boolean;
};

export type BoardFitsContent = {
  readonly heading: string;
  // A link of the owner's is being read, whether or not it is a row's.
  readonly isReading: boolean;
  // Undefined unless the read of a row's link failed.
  readonly failedLine: string | undefined;
  readonly rows: readonly BoardFitEntry[];
};

function headingOf(count: number): string {
  return `${COUNT_WORDS[count]} jobs fit on the company's board`;
}

// The gray line of an Unverified card: that jobs fit, where they do, and then
// how the company's other jobs scored.
export function unverifiedGrayLine(
  fitCount: number,
  otherScoresLine: string,
): string {
  const fitsLine = fitCount === 0 ? "" : `${headingOf(fitCount)}.`;
  return [fitsLine, otherScoresLine].filter((line) => line !== "").join(" ");
}

function rowLineOf(
  { location, first_seen_at: firstSeenAt }: BoardFitRow,
  now: Date,
  timeZone: string,
): string | undefined {
  if (firstSeenAt === null) {
    return location ?? undefined;
  }
  const ago = howLongAgoText(firstSeenAt, now, timeZone);
  return location === null ? `Posted ${ago}` : `${location}, posted ${ago}`;
}

// What the card of an unread job shows, undefined where no rows were kept. The
// listing is the link the owner gave, by "Read this one" or in the pop-up.
export function boardFitsContentOf(
  fits: readonly BoardFitRow[],
  listing: GivenListing | undefined,
  now: Date,
  timeZone: string,
): BoardFitsContent | undefined {
  if (fits.length === 0) {
    return undefined;
  }
  const isReading = listing?.read_status === "waiting";
  const hasFailed =
    listing?.read_status === "missing" &&
    fits.some((fit) => fit.url === listing.url);
  return {
    heading: headingOf(fits.length),
    isReading,
    failedLine: hasFailed ? FAILED_LINE : undefined,
    rows: fits.map((fit) => ({
      id: fit.id,
      title: fit.title,
      href: isWebAddress(fit.url) ? fit.url : undefined,
      line: rowLineOf(fit, now, timeZone),
      isBusy: isReading && fit.url === listing.url,
    })),
  };
}
