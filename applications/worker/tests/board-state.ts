// An invented person, the jobs a board gives and a client that gives them, for
// the tests of the board's tasks.
import type { Database } from "@job-finder/database/database-connection";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import type { HimalayasSearch } from "@job-finder/himalayas-client/himalayas-client";
import { vi } from "vitest";
import { storeBank } from "./bank-state.ts";

export const NOW = new Date("2026-12-10T12:00:00.000Z");

const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_PER_DAY = 86_400;
const DAYS_UNTIL_EXPIRY = 30;

export const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend"],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: ["React"],
  technologiesRuledOut: [],
};

// Null stands for a version saved with no picks.
export function addProfile(
  database: Database,
  picks: ProfilePicks | null = PICKS,
): void {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: 15_000_000,
    picks: picks ?? undefined,
    createdAt: NOW.toISOString(),
  });
}

// A profile with picks and a copy of the resume bank, at a home in the US.
export function addPerson(database: Database): void {
  addProfile(database);
  storeBank(database, { city: "Springfield", region: "IL", countryCode: "US" });
}

export function secondsDaysAgo(days: number): number {
  return NOW.getTime() / MILLISECONDS_PER_SECOND - days * SECONDS_PER_DAY;
}

export function guidOf(slug: string): string {
  return `https://himalayas.app/companies/maple-learning/jobs/${slug}`;
}

export function answeredJob(
  slug: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    title: "Senior Frontend Engineer",
    companyName: "Maple Learning",
    employmentType: "Full Time",
    minSalary: 165_000,
    maxSalary: 215_000,
    salaryPeriod: "annual",
    currency: "USD",
    locationRestrictions: [],
    description: "<p>Build the lesson editor.</p>",
    pubDate: secondsDaysAgo(1),
    expiryDate: secondsDaysAgo(-DAYS_UNTIL_EXPIRY),
    applicationLink: `${guidOf(slug)}?utm_source=api`,
    guid: guidOf(slug),
    ...overrides,
  };
}

type BoardAnswers = {
  // What page 1 of every search gives.
  readonly jobs?: readonly unknown[];
  // A search for this entry fails.
  readonly failing?: string;
  // The guids whose page is gone.
  readonly closed?: readonly string[];
};

export function boardClient({
  jobs = [],
  failing,
  closed = [],
}: BoardAnswers = {}) {
  return {
    searchJobs: vi.fn(({ query, page }: HimalayasSearch) => {
      if (query === failing) {
        return Promise.reject(new Error("Himalayas is down."));
      }
      return Promise.resolve(page === 1 ? jobs : []);
    }),
    isJobClosed: vi.fn((guid: string) =>
      Promise.resolve(closed.includes(guid)),
    ),
    pauseBetweenSearches: () => Promise.resolve(),
  };
}

export function boardJobs(database: Database): Record<string, unknown>[] {
  return database
    .prepare("SELECT * FROM board_job ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}
