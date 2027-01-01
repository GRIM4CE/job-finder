import type { BoardSalary } from "@job-finder/database/board-job-queries";
import { htmlToText } from "@job-finder/job-posting-client/html-to-text";
import { toCents } from "@job-finder/utilities/cents";
import { daysBefore } from "@job-finder/utilities/moments";
import { isFilled, trimmedText } from "@job-finder/utilities/text-checks";
import { isObject, isTextList } from "@job-finder/utilities/type-checks";
import type { HimalayasClient } from "./himalayas-client.ts";

const MOST_SEARCHES = 20;
const MOST_PAGES = 3;
// A job last updated before this is left alone.
const OLDEST_UPDATE_DAYS = 7;
const MILLISECONDS_PER_SECOND = 1000;
const NO_RESTRICTION_TEXT = "Worldwide";

// Pay given for a shorter span than a year counts that many times a year.
const PAY_PERIODS: Readonly<
  Record<string, { readonly period: "year" | "hour"; readonly times: number }>
> = {
  annual: { period: "year", times: 1 },
  monthly: { period: "year", times: 12 },
  fortnightly: { period: "year", times: 26 },
  weekly: { period: "year", times: 52 },
  hourly: { period: "hour", times: 1 },
};

export type HimalayasJob = {
  // Himalayas's own name for the job.
  readonly guid: string;
  // The link to give the owner, exactly as Himalayas gave it.
  readonly url: string;
  readonly title: string;
  readonly company: string;
  readonly employmentType: string | undefined;
  readonly locationText: string;
  readonly salary: BoardSalary | undefined;
  // Plain text.
  readonly description: string;
  readonly updatedAt: Date | undefined;
  readonly expiresAt: Date | undefined;
};

function momentOf(seconds: unknown): Date | undefined {
  return typeof seconds === "number"
    ? new Date(seconds * MILLISECONDS_PER_SECOND)
    : undefined;
}

function figureOf(value: unknown): number | undefined {
  return typeof value === "number" && value > 0 ? value : undefined;
}

function salaryOf(job: Record<string, unknown>): BoardSalary | undefined {
  const minimum = figureOf(job.minSalary) ?? figureOf(job.maxSalary);
  const maximum = figureOf(job.maxSalary) ?? minimum;
  const currency = trimmedText(job.currency);
  const salaryPeriod = String(job.salaryPeriod);
  if (
    minimum === undefined ||
    maximum === undefined ||
    currency === undefined ||
    !Object.hasOwn(PAY_PERIODS, salaryPeriod)
  ) {
    return undefined;
  }
  const { period, times } = PAY_PERIODS[salaryPeriod];
  return {
    minimumCents: toCents(minimum * times),
    maximumCents: toCents(maximum * times),
    period,
    currency,
  };
}

function locationOf(restrictions: unknown): string {
  return isTextList(restrictions) && restrictions.length > 0
    ? restrictions.join(", ")
    : NO_RESTRICTION_TEXT;
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && isFilled(value) ? value : undefined;
}

// Undefined for a job with no name, title, company, link or description.
function jobOf(item: unknown): HimalayasJob | undefined {
  if (!isObject(item)) {
    return undefined;
  }
  const guid = textOf(item.guid);
  const url = textOf(item.applicationLink);
  const title = trimmedText(item.title);
  const company = trimmedText(item.companyName);
  const description = trimmedText(htmlToText(textOf(item.description) ?? ""));
  if (
    guid === undefined ||
    url === undefined ||
    title === undefined ||
    company === undefined ||
    description === undefined
  ) {
    return undefined;
  }
  return {
    guid,
    url,
    title,
    company,
    employmentType: trimmedText(item.employmentType),
    locationText: locationOf(item.locationRestrictions),
    salary: salaryOf(item),
    description,
    updatedAt: momentOf(item.pubDate),
    expiresAt: momentOf(item.expiryDate),
  };
}

// The jobs of an answer, each once by its guid.
export function readHimalayasJobs(
  items: readonly unknown[],
): readonly HimalayasJob[] {
  const jobs = new Map<string, HimalayasJob>();
  for (const item of items) {
    const job = jobOf(item);
    if (job !== undefined) {
      jobs.set(job.guid, job);
    }
  }
  return [...jobs.values()];
}

// Updated too long ago, or past the day it expires.
export function isPastDate(job: HimalayasJob, now: Date): boolean {
  return (
    isStale(job, now) || (job.expiresAt !== undefined && job.expiresAt < now)
  );
}

function isStale(job: HimalayasJob, now: Date): boolean {
  return (
    job.updatedAt !== undefined &&
    job.updatedAt < daysBefore(now, OLDEST_UPDATE_DAYS)
  );
}

// Each entry once in any letter case, the first 20.
export function searchTermsOf(entries: readonly string[]): readonly string[] {
  const terms = new Map<string, string>();
  for (const entry of entries) {
    const key = entry.toLowerCase();
    if (!terms.has(key)) {
      terms.set(key, entry);
    }
  }
  return [...terms.values()].slice(0, MOST_SEARCHES);
}

export type HimalayasCheck = {
  readonly terms: readonly string[];
  readonly country: string | undefined;
  readonly now: Date;
};

export type HimalayasFindings = {
  readonly jobs: readonly HimalayasJob[];
  // Set when a search failed; the jobs are those found before it.
  readonly failure: Error | undefined;
};

type Search = HimalayasClient["searchJobs"];

// Every search after the first waits its turn.
function pacedSearch(client: HimalayasClient): Search {
  let hasAsked = false;
  return async (search) => {
    if (hasAsked) {
      await client.pauseBetweenSearches();
    }
    hasAsked = true;
    return client.searchJobs(search);
  };
}

// The pages of one search, newest first, so it stops at the first page that
// holds a stale job.
async function searchTerm(
  search: Search,
  query: string,
  { country, now }: HimalayasCheck,
  found: unknown[],
): Promise<void> {
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const items = await search({ query, country, page });
    found.push(...items);
    const isLastPage =
      items.length === 0 ||
      readHimalayasJobs(items).some((job) => isStale(job, now));
    if (isLastPage) {
      return;
    }
  }
}

export async function findHimalayasJobs(
  client: HimalayasClient,
  check: HimalayasCheck,
): Promise<HimalayasFindings> {
  const search = pacedSearch(client);
  const found: unknown[] = [];
  let failure: Error | undefined;
  try {
    for (const term of check.terms) {
      await searchTerm(search, term, check, found);
    }
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
  }
  return { jobs: readHimalayasJobs(found), failure };
}
