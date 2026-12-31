// Invented jobs as a board lists them, for the tests of adding one.
import type { BoardPosting } from "../add-board-posting.ts";

export const NOW = new Date("2026-12-10T12:00:00.000Z");
export const JOB_LINK =
  "https://himalayas.app/companies/maple-learning/jobs/senior-frontend-engineer?utm_source=api";
export const RELISTED_LINK =
  "https://himalayas.app/companies/maple-learning/jobs/senior-frontend-engineer-2?utm_source=api";

export function boardPosting(
  overrides: Partial<BoardPosting> = {},
): BoardPosting {
  return {
    board: "himalayas",
    url: JOB_LINK,
    title: "Senior Frontend Engineer",
    company: "Maple Learning",
    locationText: "Canada, Mexico",
    salary: {
      minimumCents: 16_500_000,
      maximumCents: 21_500_000,
      period: "year",
      currency: "USD",
    },
    description: "Build the lesson editor.",
    postedAt: undefined,
    ...overrides,
  };
}
