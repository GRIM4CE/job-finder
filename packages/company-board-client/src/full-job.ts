// What the four boards' readers share: putting a board's answer and what the
// collection said of the job together.
import type {
  BoardSalary,
  FullBoardJob,
} from "@job-finder/database/board-job-queries";
import { toCents } from "@job-finder/utilities/cents";
import { trimmedText } from "@job-finder/utilities/text-checks";
import { isObject } from "@job-finder/utilities/type-checks";
import type { ListedJob } from "./company-board-client.ts";

// How a board's way of working reads, with "_" and "-" taken out.
const WAYS_OF_WORKING: Readonly<Record<string, string>> = {
  remote: "remote",
  hybrid: "hybrid",
  onsite: "on-site",
};

export type BoardAnswer = {
  readonly title: unknown;
  // Left out by a board that gives no company's name.
  readonly company?: unknown;
  readonly places: readonly unknown[];
  readonly wayOfWorking?: unknown;
  readonly salary: BoardSalary | undefined;
  // Plain text, in the order it reads.
  readonly texts: readonly unknown[];
  readonly postedAt: unknown;
};

// A list's objects, or none for anything else.
export function objectsIn(
  value: unknown,
): readonly Readonly<Record<string, unknown>>[] {
  return Array.isArray(value) ? (value as unknown[]).filter(isObject) : [];
}

export function joinedTexts(
  texts: readonly unknown[],
  separator: string,
): string {
  return texts
    .map((text) => trimmedText(text))
    .filter((text) => text !== undefined)
    .join(separator);
}

function withCapital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

// The collection often gives a short code, all in lowercase.
function collectionNameOf(company: string): string {
  return company === company.toLowerCase() ? withCapital(company) : company;
}

function wayOf(value: unknown): string | undefined {
  const key = String(value).toLowerCase().replaceAll(/[_-]/g, "");
  return Object.hasOwn(WAYS_OF_WORKING, key) ? WAYS_OF_WORKING[key] : undefined;
}

// It is how a model learns that a job is remote.
function placeOf(
  { places, wayOfWorking }: BoardAnswer,
  listedPlace: string | undefined,
): string | undefined {
  const place = joinedTexts(places, "; ") || listedPlace;
  const way = wayOf(wayOfWorking);
  if (way === undefined) {
    return place;
  }
  return place === undefined ? withCapital(way) : `${place} (${way})`;
}

// Undefined for no time, or one that cannot be read.
export function momentOf(value: unknown): string | undefined {
  const moment =
    typeof value === "string" || typeof value === "number"
      ? new Date(value)
      : undefined;
  return moment === undefined || Number.isNaN(moment.getTime())
    ? undefined
    : moment.toISOString();
}

// "gone" for an answer with no text for the job.
export function fullJobOf(
  answer: BoardAnswer,
  listed: ListedJob,
): FullBoardJob | "gone" {
  const description = joinedTexts(answer.texts, "\n\n");
  if (description === "") {
    return "gone";
  }
  return {
    title: trimmedText(answer.title) ?? listed.title,
    company: trimmedText(answer.company) ?? collectionNameOf(listed.company),
    locationText: placeOf(answer, listed.locationText),
    salary: answer.salary,
    description,
    postedAt: momentOf(answer.postedAt),
  };
}

// A figure of pay in whole units of its currency, in cents.
export function centsOf(value: unknown): number | undefined {
  return typeof value === "number" ? toCents(value) : undefined;
}

export type PayRange = {
  // In cents. Anything that is not a figure above zero is passed over.
  readonly figures: readonly (number | undefined)[];
  readonly currency: unknown;
  // Undefined for any other interval.
  readonly period: "year" | "hour" | undefined;
};

export function figuresOf(range: PayRange): readonly number[] {
  return range.figures.filter(
    (figure): figure is number => figure !== undefined && figure > 0,
  );
}

// From the lowest figure to the highest. None with no figure, or when the ranges
// that have one differ in currency or interval, or lack either.
export function salaryOf(ranges: readonly PayRange[]): BoardSalary | undefined {
  const paid = ranges.filter((range) => figuresOf(range).length > 0);
  const currencies = new Set(paid.map((range) => trimmedText(range.currency)));
  const periods = new Set(paid.map((range) => range.period));
  const [currency] = currencies;
  const [period] = periods;
  if (currencies.size !== 1 || periods.size !== 1) {
    return undefined;
  }
  if (currency === undefined || period === undefined) {
    return undefined;
  }
  const figures = paid.flatMap((range) => figuresOf(range));
  return {
    minimumCents: Math.min(...figures),
    maximumCents: Math.max(...figures),
    period,
    currency,
  };
}
