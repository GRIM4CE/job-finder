// The free rules that keep a row of the collection, which run on about a million
// rows: the cheap ones first.
import { isTitleWanted } from "@job-finder/posting-sorting/title-rules";
import { daysBefore } from "@job-finder/utilities/moments";
import { trimmedText } from "@job-finder/utilities/text-checks";
import { isObject } from "@job-finder/utilities/type-checks";
import type { ListedJob } from "./company-board-client.ts";
import { jobLinkOf } from "./job-link.ts";

const RECENT_DAYS = 3;
const BOARDS = new Set(["greenhouse", "lever", "ashby", "workable"]);
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const REGION_NAMES = new Intl.DisplayNames(["en"], {
  type: "region",
  fallback: "none",
});

// Names in use that are not the ones above, each with its country's code.
const OTHER_NAMES: Readonly<Record<string, string>> = {
  uk: "GB",
  uae: "AE",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  korea: "KR",
  "czech republic": "CZ",
  turkey: "TR",
};

// Also a state of the United States.
const LEFT_OUT_NAME = "georgia";
// What the United States is also written as.
const UNITED_STATES_WORDS = ["USA", "U.S."];

const PLACE_CUTS =
  /[,;:/|()]|\s[-–—]\s|(?<![\p{L}\p{N}])(?:or|and)(?![\p{L}\p{N}])/iu;
const WAY_WORDS =
  /(?<![\p{L}\p{N}])(?:remote|hybrid|on-site|in-office|only)(?![\p{L}\p{N}])/giu;
const PATTERN_CHARACTERS = /[$()*+.?[\\\]^{|}]/g;

function countryNames(): ReadonlySet<string> {
  const names = new Set<string>();
  for (const first of LETTERS) {
    for (const second of LETTERS) {
      const name = REGION_NAMES.of(`${first}${second}`);
      if (name !== undefined) {
        names.add(name.toLowerCase());
      }
    }
  }
  names.delete(LEFT_OUT_NAME);
  return names;
}

const COUNTRY_NAMES = countryNames();

export type HomeCountry = {
  // The two letters.
  readonly code: string;
  // The country's name in English.
  readonly name: string;
};

// The home country and the two patterns that find it in a place: its name in any
// letter case, and its code only in capitals.
export type Home = {
  readonly code: string;
  readonly name: RegExp;
  readonly capitals: RegExp;
};

function wholeWordsPattern(words: readonly string[], flags: string): RegExp {
  const sought = words
    .map((word) => word.replaceAll(PATTERN_CHARACTERS, "\\$&"))
    .join("|");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${sought})(?![\\p{L}\\p{N}])`,
    flags,
  );
}

export function homeOf(country: HomeCountry | undefined): Home | undefined {
  if (country === undefined) {
    return undefined;
  }
  const code = country.code.toUpperCase();
  const capitals = code === "US" ? [code, ...UNITED_STATES_WORDS] : [code];
  return {
    code,
    name: wholeWordsPattern([country.name], "iu"),
    capitals: wholeWordsPattern(capitals, "u"),
  };
}

function isOtherCountry(part: string, homeCode: string): boolean {
  const name = part.replaceAll(WAY_WORDS, " ").replaceAll(/\s+/g, " ").trim();
  const words = name.toLowerCase();
  return Object.hasOwn(OTHER_NAMES, words)
    ? OTHER_NAMES[words] !== homeCode
    : COUNTRY_NAMES.has(words);
}

// A place that holds the home is kept, whatever else it names.
export function namesOnlyElsewhere(place: string, home: Home): boolean {
  if (home.name.test(place) || home.capitals.test(place)) {
    return false;
  }
  return place
    .split(PLACE_CUTS)
    .some((part) => isOtherCountry(part, home.code));
}

export type RowRules = {
  readonly now: Date;
  // Undefined keeps every place.
  readonly home: Home | undefined;
};

export type KeptRow = ListedJob & {
  // In milliseconds, to put the newest first.
  readonly firstSeen: number;
};

// Undefined for a row first seen too long ago, or with no such time.
function recentTimeOf(value: unknown, now: Date): number | undefined {
  const moment = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return moment > daysBefore(now, RECENT_DAYS).getTime() ? moment : undefined;
}

function isOfReadBoard(row: Readonly<Record<string, unknown>>): boolean {
  return (
    typeof row.ats === "string" &&
    BOARDS.has(row.ats.toLowerCase()) &&
    row.is_recruiter !== true
  );
}

// The row's title, company and link, or undefined when one is lacking, the title
// is unwanted or the link is not one a board can be asked about.
function namedJobOf(row: Readonly<Record<string, unknown>>) {
  const title = trimmedText(row.title);
  if (title === undefined || !isTitleWanted(title)) {
    return undefined;
  }
  const company = trimmedText(row.company);
  const url = trimmedText(row.url);
  if (company === undefined || url === undefined) {
    return undefined;
  }
  return jobLinkOf(url, company) === undefined
    ? undefined
    : { title, company, url };
}

function isElsewhere(
  place: string | undefined,
  home: Home | undefined,
): boolean {
  return (
    place !== undefined && home !== undefined && namesOnlyElsewhere(place, home)
  );
}

export function keepRow(
  row: unknown,
  { now, home }: RowRules,
): KeptRow | undefined {
  if (!isObject(row)) {
    return undefined;
  }
  const firstSeen = recentTimeOf(row.first_seen, now);
  if (firstSeen === undefined || !isOfReadBoard(row)) {
    return undefined;
  }
  const job = namedJobOf(row);
  const locationText = trimmedText(row.location);
  return job === undefined || isElsewhere(locationText, home)
    ? undefined
    : { ...job, locationText, firstSeen };
}
