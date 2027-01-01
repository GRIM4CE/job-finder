import type {
  JobPageReadCounts,
  SiteWeeks,
  TryCount,
} from "@job-finder/database/job-page-read-counts";
import { daysAfter } from "@job-finder/utilities/moments";
import {
  calendarDateText,
  shortDateText,
} from "@job-finder/utilities/time-formatting";

const LINKEDIN_SITE = "linkedin";
const SITE_NAMES = new Map([
  [LINKEDIN_SITE, "LinkedIn"],
  ["built_in", "Built In"],
]);
const DAYS_FROM_SUNDAY_TO_SATURDAY = 6;
const NO_VALUE = "–";
const NO_TRIES: TryCount = { triedCount: 0, readCount: 0 };

type Table = {
  readonly name: string;
  readonly columns: readonly string[];
  readonly rows: readonly {
    readonly name: string;
    readonly values: readonly string[];
  }[];
};

export type JobPageReadsText = {
  readonly firstLine: string;
  // Whether the first line warns.
  readonly isWarning: boolean;
  readonly secondLine: string;
  readonly tables: readonly Table[];
};

// A warning when more than half of the first tries were not read.
function firstLineOf({ triedCount, readCount }: TryCount) {
  if (triedCount === 0) {
    return {
      firstLine: "LinkedIn was asked for no page this week.",
      isWarning: false,
    };
  }
  const refused = triedCount - readCount;
  const tries = triedCount === 1 ? "try" : "tries";
  return {
    firstLine: `LinkedIn refused ${String(refused)} of ${String(triedCount)} first ${tries} this week.`,
    isWarning: refused * 2 > triedCount,
  };
}

function secondLineOf({ triedCount, readCount }: TryCount): string {
  if (triedCount === 0) {
    return "No second try was made this week.";
  }
  const times = triedCount === 1 ? "time" : "times";
  return `A second try was read ${String(readCount)} of ${String(triedCount)} ${times}.`;
}

// "Dec 20 to 26", and "Nov 29 to Dec 5" across two months.
function daysOfWeekText(sunday: string): string {
  const saturday = daysAfter(
    new Date(`${sunday}T12:00:00Z`),
    DAYS_FROM_SUNDAY_TO_SATURDAY,
  );
  const isOneMonth = saturday.getUTCMonth() === new Date(sunday).getUTCMonth();
  const end = isOneMonth
    ? String(saturday.getUTCDate())
    : shortDateText(saturday.toISOString(), "UTC");
  return `${calendarDateText(sunday)} to ${end}`;
}

function tryText({ triedCount, readCount }: TryCount): string {
  return triedCount === 0
    ? NO_VALUE
    : `${String(readCount)} of ${String(triedCount)}`;
}

// Only LinkedIn's jobs are looked up on companies' boards.
function tableOf(
  { site, weeks }: SiteWeeks,
  { weekStarts, boardReadCounts }: JobPageReadCounts,
): Table {
  const isLinkedIn = site === LINKEDIN_SITE;
  return {
    name: SITE_NAMES.get(site) ?? site,
    columns: [
      "Week",
      ...(isLinkedIn ? ["On the company's board"] : []),
      "First try",
      "Second try",
      "Not read",
    ],
    rows: weeks.map((week, index) => ({
      name: index === 0 ? "This week" : daysOfWeekText(weekStarts[index]),
      values: [
        ...(isLinkedIn ? [String(boardReadCounts[index])] : []),
        tryText(week.firstTry),
        tryText(week.secondTry),
        String(week.unreadJobCount),
      ],
    })),
  };
}

// Everything the card Job pages says.
export function jobPageReadsText(counts: JobPageReadCounts): JobPageReadsText {
  const thisWeek = counts.sites.find(({ site }) => site === LINKEDIN_SITE)
    ?.weeks[0];
  return {
    ...firstLineOf(thisWeek?.firstTry ?? NO_TRIES),
    secondLine: secondLineOf(thisWeek?.secondTry ?? NO_TRIES),
    tables: counts.sites.map((site) => tableOf(site, counts)),
  };
}
