// Invented jobs in the shape Himalayas gives them.
export const NOW = new Date("2026-12-10T12:00:00.000Z");

const SECONDS_PER_DAY = 86_400;
const MILLISECONDS_PER_SECOND = 1000;

const DAYS_UNTIL_EXPIRY = 30;

export function secondsDaysAgo(days: number): number {
  return NOW.getTime() / MILLISECONDS_PER_SECOND - days * SECONDS_PER_DAY;
}

export function jobLink(slug: string): string {
  return `https://himalayas.app/companies/maple-learning/jobs/${slug}`;
}

export function answeredJob(
  slug: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    title: "Senior Frontend Engineer",
    companyName: "Maple Learning",
    companySlug: "maple-learning",
    employmentType: "Full Time",
    minSalary: 165_000,
    maxSalary: 215_000,
    salaryPeriod: "annual",
    currency: "USD",
    locationRestrictions: ["Canada", "Mexico"],
    description: "<h3>Who we are</h3><p>We teach.</p>",
    pubDate: secondsDaysAgo(1),
    expiryDate: secondsDaysAgo(-DAYS_UNTIL_EXPIRY),
    applicationLink: `${jobLink(slug)}?utm_source=api`,
    guid: jobLink(slug),
    ...overrides,
  };
}
