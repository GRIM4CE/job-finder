import type { Database } from "@job-finder/database/database-connection";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import type {
  ClaudeMessage,
  ClaudeMessageParams,
} from "@job-finder/anthropic-client/claude-client";
import type { OwnerHome } from "@job-finder/portfolio-client/owner-home";
import { vi } from "vitest";
import type { ScoredPosting, ScoringProfile } from "../score-posting.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

export const SCORE = {
  canDo: 91,
  wantIt: 86,
  worthApplying: 88,
  reasons: {
    canDo: "Matches the stack.",
    wantIt: "Remote and small.",
    worthApplying: "Worth the time.",
  },
  summary: "Own the editor and sharing features in a small team.",
  summarySections: {
    theCompany: ["Document editing software for design teams"],
    theJob: ["Own the editor and sharing features."],
    payAndBenefits: ["$120,000 to $150,000 a year"],
  },
};
// What Claude answers: the score, after the list of what rules the job out.
export const ANSWER = { ruledOut: [], ...SCORE };
export const POSTING: ScoredPosting = {
  title: "Product Engineer",
  company: "Harbor & Finch",
  location: "Remote",
};
export const EMPTY_DETAILS: ListingDetails = {
  isOpen: undefined,
  locationText: undefined,
  salary: undefined,
  description: undefined,
  industry: undefined,
  postedAt: undefined,
};
export const FULL_DETAILS: ListingDetails = {
  isOpen: true,
  locationText: "Remote, United States",
  salary: {
    minimumCents: 12_000_000,
    maximumCents: 15_050_000,
    period: "year",
    currency: "USD",
  },
  description: "Build the editor.",
  industry: "Software",
  postedAt: undefined,
};
export const FULL_PROFILE: ScoringProfile = {
  body: "Ten years building web products.",
  minimum_salary_cents: 15_000_000,
  picks: null,
};
export const FULL_HOME: OwnerHome = {
  city: "Springfield",
  region: "IL",
  country: "United States",
};
export const NO_HOME: OwnerHome = {
  city: undefined,
  region: undefined,
  country: undefined,
};
export const BARE_PROFILE: ScoringProfile = {
  body: "Ten years building web products.",
  minimum_salary_cents: null,
  picks: null,
};

export function answeringClient(database: Database, answer: unknown) {
  const create = vi.fn<
    (
      params: ClaudeMessageParams,
      details: { feature: string },
    ) => Promise<ClaudeMessage>
  >(() =>
    Promise.resolve({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(answer) }],
      usage: { input_tokens: 3000, output_tokens: 1000 },
    }),
  );
  return {
    create,
    client: {
      context: { database, now: NOW, postingId: undefined },
      messages: { create },
    },
  };
}
