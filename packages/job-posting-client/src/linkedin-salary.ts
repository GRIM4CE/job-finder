import { toCents } from "@job-finder/utilities/cents";
import type { ListingSalary } from "./listing-details.ts";

const THOUSAND = 1000;
const CURRENCY = "USD";

type Salary = ListingSalary | undefined;
type Period = ListingSalary["period"];

type Range = {
  readonly minimum: number;
  readonly maximum: number;
  readonly period: Period | undefined;
  readonly isThousands: boolean;
  // True when a month, week, day or pay-period marker follows the range.
  readonly isOtherPeriod: boolean;
};

const PAY_BLOCK_PERIODS: Readonly<Record<string, Period>> = {
  yr: "year",
  hr: "hour",
};
const MARKER_PERIODS: Readonly<Record<string, Period>> = {
  "/yr": "year",
  "/year": "year",
  "per year": "year",
  "a year": "year",
  annually: "year",
  "/hr": "hour",
  "/hour": "hour",
  "per hour": "hour",
  "an hour": "hour",
};

const NUMBER = String.raw`\d+(?:,\d+)*(?:\.\d+)?`;
const DOLLAR_AMOUNT = String.raw`(?:USD\s*)?\$\s*(${NUMBER})`;
const THOUSANDS_AMOUNT = String.raw`(?:USD\s*)?\$\s*(\d+(?:\.\d+)?)K\b`;
const SEPARATOR = String.raw`\s*(?:-|–|—|to)\s*`;
const KNOWN_MARKER = String.raw`\s*(?:\/\s*(?:yr|year|hr|hour)|per\s+(?:year|hour)|a\s+year|an\s+hour|annually)\b`;
// "USD" and an opening bracket may stand between the second amount and the
// marker, in either order.
const OTHER_MARKER = String.raw`(?:\s*(?:USD\b|[(\[{]))*\s*(?:(?:\/\s*|per\s+|a\s+)(?:month|mo|week|wk|day|pay\s+period)\b|(?:monthly|semimonthly|semi-monthly|weekly|biweekly|bi-weekly|daily)\b)`;
const MARKER = String.raw`(?:(${KNOWN_MARKER})|(${OTHER_MARKER}))?`;
const DOLLAR_RANGE = new RegExp(
  `${DOLLAR_AMOUNT}${SEPARATOR}${DOLLAR_AMOUNT}${MARKER}`,
  "gi",
);
const THOUSANDS_RANGE = new RegExp(
  `${THOUSANDS_AMOUNT}${SEPARATOR}${THOUSANDS_AMOUNT}${MARKER}`,
  "gi",
);
const PAY_BLOCK_AMOUNT = String.raw`\$(${NUMBER})\/(yr|hr)`;
const PAY_BLOCK = new RegExp(
  String.raw`^${PAY_BLOCK_AMOUNT}(?:\s*-\s*${PAY_BLOCK_AMOUNT})?$`,
  "i",
);
const WELL_FORMED_AMOUNT = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?$/;
const WHITE_SPACE = /\s+/g;

function dollarsOf(text: string | undefined): number | undefined {
  return text !== undefined && WELL_FORMED_AMOUNT.test(text)
    ? Number(text.replaceAll(",", ""))
    : undefined;
}

// Another unit, two units that differ and another currency give no salary.
export function salaryFromPayBlock(text: string): Salary {
  const match = PAY_BLOCK.exec(text.trim().replaceAll(WHITE_SPACE, " "));
  if (match === null) {
    return undefined;
  }
  const [, first, firstUnit = "", second, secondUnit] = match;
  const minimum = dollarsOf(first);
  const maximum = second === undefined ? minimum : dollarsOf(second);
  const period = PAY_BLOCK_PERIODS[firstUnit.toLowerCase()];
  const isSameUnit =
    secondUnit === undefined ||
    secondUnit.toLowerCase() === firstUnit.toLowerCase();
  if (
    minimum === undefined ||
    maximum === undefined ||
    period === undefined ||
    !isSameUnit
  ) {
    return undefined;
  }
  return {
    minimumCents: toCents(minimum),
    maximumCents: toCents(maximum),
    period,
    currency: CURRENCY,
  };
}

function periodOfMarker(marker: string | undefined): Period | undefined {
  if (marker === undefined) {
    return undefined;
  }
  const words = marker
    .trim()
    .toLowerCase()
    .replaceAll(WHITE_SPACE, " ")
    .replace("/ ", "/");
  return MARKER_PERIODS[words];
}

function dollarRangesIn(text: string): Range[] {
  return [...text.matchAll(DOLLAR_RANGE)].flatMap((match) => {
    const [, first, second, marker, otherMarker] = match;
    const minimum = dollarsOf(first);
    const maximum = dollarsOf(second);
    if (minimum === undefined || maximum === undefined) {
      return [];
    }
    const period = periodOfMarker(marker);
    return [
      {
        minimum,
        maximum,
        period,
        isThousands: false,
        isOtherPeriod: otherMarker !== undefined,
      },
    ];
  });
}

function thousandsRangesIn(text: string): Range[] {
  return [...text.matchAll(THOUSANDS_RANGE)].map(
    ([, first = "", second = "", marker, otherMarker]) => ({
      minimum: Number(first) * THOUSAND,
      maximum: Number(second) * THOUSAND,
      period: periodOfMarker(marker),
      isThousands: true,
      isOtherPeriod: otherMarker !== undefined,
    }),
  );
}

// Without a marker, "K" amounts and amounts of 1,000 dollars or more are a
// year, and smaller amounts give none.
function salaryOfRange(range: Range): Salary {
  const isYearly =
    range.isThousands ||
    (range.minimum >= THOUSAND && range.maximum >= THOUSAND);
  const period = range.period ?? (isYearly ? "year" : undefined);
  if (period === undefined) {
    return undefined;
  }
  return {
    minimumCents: toCents(range.minimum),
    maximumCents: toCents(range.maximum),
    period,
    currency: CURRENCY,
  };
}

// The markers are left out on purpose: two ranges with the same cents are the
// same.
function centsKeyOf(range: Range): string {
  return `${String(toCents(range.minimum))}:${String(toCents(range.maximum))}`;
}

// Pay is never guessed. Only one range of dollars counts, written once or more.
// Two different ranges, copies that give different periods, or a month, week,
// day or pay-period marker after any range give no salary.
export function salaryFromDescription(text: string): Salary {
  const ranges = [...dollarRangesIn(text), ...thousandsRangesIn(text)];
  const centsKeys = new Set(ranges.map(centsKeyOf));
  if (centsKeys.size !== 1 || ranges.some((range) => range.isOtherPeriod)) {
    return undefined;
  }
  const salaries = ranges
    .map(salaryOfRange)
    .filter((salary) => salary !== undefined);
  const periods = new Set(salaries.map((salary) => salary.period));
  return periods.size === 1 ? salaries[0] : undefined;
}
