import { daysBefore } from "@job-finder/utilities/moments";
import { weekStart } from "@job-finder/utilities/time-formatting";
import type { Database } from "../database-connection.ts";
import type { ListingReadStatus } from "../jobs/listing-queries.ts";
import type { ListingTryRow } from "../jobs/listing-try-queries.ts";
import { weekStartsEndingNow } from "./application-counts.ts";

const WEEK_COUNT = 4;
// Reaches past the start of the oldest week in any time zone.
const DAYS_READ = 35;
const LINKEDIN_SITE = "linkedin";
const BUILT_IN_SITE = "built_in";

export type TryCount = {
  readonly triedCount: number;
  readonly readCount: number;
};

export type WeekTries = {
  readonly firstTry: TryCount;
  readonly secondTry: TryCount;
  readonly unreadJobCount: number;
};

export type SiteWeeks = {
  // As listing_try.site stores it.
  readonly site: string;
  // One for each of weekStarts, in its order.
  readonly weeks: readonly WeekTries[];
};

export type JobPageReadCounts = {
  // The Sundays of the four weeks as "2026-12-27", newest first.
  readonly weekStarts: readonly string[];
  // The jobs read on a company's board, one number for each of weekStarts.
  readonly boardReadCounts: readonly number[];
  readonly sites: readonly SiteWeeks[];
};

type RecentTry = Pick<
  ListingTryRow,
  "posting_id" | "site" | "try_number" | "outcome" | "tried_at"
> & { readonly read_status: ListingReadStatus };

// A try in one of the weeks, at the index of that week.
type PlacedTry = RecentTry & { readonly week: number };

function readRecentTries(database: Database, since: string): RecentTry[] {
  return database
    .prepare(
      `SELECT listing_try.posting_id, listing_try.site, listing_try.try_number,
              listing_try.outcome, listing_try.tried_at, listing.read_status
         FROM listing_try
         JOIN listing ON listing.posting_id = listing_try.posting_id
        WHERE listing_try.tried_at >= ?
        ORDER BY listing_try.id`,
    )
    .all(since) as RecentTry[];
}

function readBoardReadTimes(database: Database, since: string): string[] {
  const rows = database
    .prepare(
      `SELECT read_at FROM listing
        WHERE company_board_url IS NOT NULL AND read_status = 'read'
          AND read_at >= ?`,
    )
    .all(since) as { read_at: string }[];
  return rows.map((row) => row.read_at);
}

function countTries(tries: readonly PlacedTry[]): TryCount {
  return {
    triedCount: tries.length,
    readCount: tries.filter((one) => one.outcome === "read").length,
  };
}

// A gone page was not refused and cannot be read, so it is in neither number.
function weekTries(
  tries: readonly PlacedTry[],
  unreadJobs: readonly PlacedTry[],
): WeekTries {
  const counted = tries.filter((one) => one.outcome !== "gone");
  return {
    firstTry: countTries(counted.filter((one) => one.try_number === 1)),
    secondTry: countTries(counted.filter((one) => one.try_number > 1)),
    unreadJobCount: unreadJobs.length,
  };
}

// LinkedIn first, with a try or not, then Built In and the rest by name.
function sitesOf(tries: readonly PlacedTry[]): string[] {
  const tried = new Set(
    tries.filter((one) => one.outcome !== "gone").map((one) => one.site),
  );
  const builtIn = tried.has(BUILT_IN_SITE) ? [BUILT_IN_SITE] : [];
  tried.delete(LINKEDIN_SITE);
  tried.delete(BUILT_IN_SITE);
  return [
    LINKEDIN_SITE,
    ...builtIn,
    ...[...tried].toSorted((first, second) => first.localeCompare(second)),
  ];
}

function siteWeeks(
  site: string,
  weekStarts: readonly string[],
  tries: readonly PlacedTry[],
  unreadJobs: readonly PlacedTry[],
): SiteWeeks {
  return {
    site,
    weeks: weekStarts.map((_start, week) => {
      const isHere = (one: PlacedTry) => one.site === site && one.week === week;
      return weekTries(tries.filter(isHere), unreadJobs.filter(isHere));
    }),
  };
}

// A job counts once, by its latest try, while its listing is missing.
export function countJobPageReadsByWeek(
  database: Database,
  now: Date,
  timeZone: string,
): JobPageReadCounts {
  const weekStarts = weekStartsEndingNow(
    WEEK_COUNT,
    now,
    timeZone,
  ).toReversed();
  const weekOf = (time: string) =>
    weekStarts.indexOf(weekStart(time, timeZone));
  const since = daysBefore(now, DAYS_READ).toISOString();
  const recent = readRecentTries(database, since).map((one) => ({
    ...one,
    week: weekOf(one.tried_at),
  }));
  const latest = new Map(recent.map((one) => [one.posting_id, one]));
  const unread = [...latest.values()].filter(
    (one) => one.read_status === "missing",
  );
  const tries = recent.filter((one) => one.week >= 0);
  const boardWeeks = readBoardReadTimes(database, since).map(weekOf);
  return {
    weekStarts,
    boardReadCounts: weekStarts.map(
      (_start, week) => boardWeeks.filter((one) => one === week).length,
    ),
    sites: sitesOf(tries).map((site) =>
      siteWeeks(site, weekStarts, tries, unread),
    ),
  };
}
