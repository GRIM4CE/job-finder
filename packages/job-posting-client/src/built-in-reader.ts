import { toCents } from "@job-finder/utilities/cents";
import { trimmedText } from "@job-finder/utilities/text-checks";
import { parse } from "parse5";
import { htmlToText } from "./html-to-text.ts";
import {
  asList,
  asObject,
  findJobPostingInPage,
  findTextInPage,
  type JsonObject,
} from "./job-posting-data.ts";
import type { ListingDetails, ListingSalary } from "./listing-details.ts";
import { postedAtOf } from "./posted-time.ts";

const POSTED_LINE = /^(re)?posted\b.*\b(ago|yesterday|today|just now)$/i;
const REMOTE_TYPE = "TELECOMMUTE";
const SALARY_PERIODS: Readonly<Record<string, ListingSalary["period"]>> = {
  YEAR: "year",
  HOUR: "hour",
};

function isOpenOf(jobPosting: JsonObject, now: Date): ListingDetails["isOpen"] {
  const validThrough = trimmedText(jobPosting.validThrough);
  if (validThrough === undefined) {
    return undefined;
  }
  const closesAt = Date.parse(validThrough);
  return Number.isNaN(closesAt) ? undefined : closesAt > now.getTime();
}

function addressText(place: unknown): string | undefined {
  const address = asObject(asObject(place)?.address);
  if (address === undefined) {
    return undefined;
  }
  const parts = [
    trimmedText(address.addressLocality),
    trimmedText(address.addressRegion),
    trimmedText(address.addressCountry),
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(", ");
}

function applicantNames(jobPosting: JsonObject): string[] {
  return asList(jobPosting.applicantLocationRequirements)
    .map((requirement) => trimmedText(asObject(requirement)?.name))
    .filter((name) => name !== undefined);
}

function locationTextOf(jobPosting: JsonObject): string | undefined {
  const applicants = applicantNames(jobPosting);
  const parts = [
    jobPosting.jobLocationType === REMOTE_TYPE ? "Remote" : undefined,
    ...asList(jobPosting.jobLocation).map(addressText),
    applicants.length === 0
      ? undefined
      : `Applicants in ${applicants.join(", ")}`,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join("; ");
}

function centsOf(amount: unknown): number | undefined {
  return typeof amount === "number" && Number.isFinite(amount)
    ? toCents(amount)
    : undefined;
}

function periodOf(value: JsonObject): ListingSalary["period"] | undefined {
  const unit = trimmedText(value.unitText)?.toUpperCase();
  return unit === undefined ? undefined : SALARY_PERIODS[unit];
}

// One end alone, or a value mixed with one end, is no range.
function centsRangeOf(value: JsonObject) {
  const minimumCents = centsOf(value.minValue);
  const maximumCents = centsOf(value.maxValue);
  if (minimumCents !== undefined && maximumCents !== undefined) {
    return { minimumCents, maximumCents };
  }
  const isRangeStarted =
    minimumCents !== undefined || maximumCents !== undefined;
  const single = isRangeStarted ? undefined : centsOf(value.value);
  return single === undefined
    ? undefined
    : { minimumCents: single, maximumCents: single };
}

function salaryOf(jobPosting: JsonObject): ListingSalary | undefined {
  const baseSalary = asObject(jobPosting.baseSalary);
  const value = asObject(baseSalary?.value);
  const currency = trimmedText(baseSalary?.currency);
  const period = value === undefined ? undefined : periodOf(value);
  const range = value === undefined ? undefined : centsRangeOf(value);
  if (range === undefined || currency === undefined || period === undefined) {
    return undefined;
  }
  return { ...range, period, currency };
}

function descriptionOf(jobPosting: JsonObject): string | undefined {
  const html = trimmedText(jobPosting.description);
  const text = html === undefined ? "" : htmlToText(html);
  return text === "" ? undefined : text;
}

function industryOf(jobPosting: JsonObject): string | undefined {
  const names = asList(jobPosting.industry)
    .map(trimmedText)
    .filter((name) => name !== undefined);
  return names.length === 0 ? undefined : names.join(", ");
}

// The page's structured date has no time, so the "Posted 3 Hours Ago" line
// comes first.
function postedAtIn(
  html: string,
  jobPosting: JsonObject,
  now: Date,
): Date | undefined {
  return (
    postedAtOf(findTextInPage(parse(html), POSTED_LINE), now) ??
    postedAtOf(trimmedText(jobPosting.datePosted), now)
  );
}

// The page is only read as data: nothing in it runs (record 0004).
export function readBuiltInListing(
  html: string,
  now: Date,
): ListingDetails | undefined {
  const jobPosting = findJobPostingInPage(html);
  if (jobPosting === undefined) {
    return undefined;
  }
  return {
    isOpen: isOpenOf(jobPosting, now),
    locationText: locationTextOf(jobPosting),
    salary: salaryOf(jobPosting),
    description: descriptionOf(jobPosting),
    industry: industryOf(jobPosting),
    postedAt: postedAtIn(html, jobPosting, now),
    title: trimmedText(jobPosting.title),
    company: trimmedText(asObject(jobPosting.hiringOrganization)?.name),
  };
}
