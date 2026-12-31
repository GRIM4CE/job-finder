// An invented person, their bank and a job, for the tests of the sort.
import type {
  ClaudeMessage,
  ClaudeMessageParams,
} from "@job-finder/anthropic-client/claude-client";
import type { Database } from "@job-finder/database/database-connection";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { vi } from "vitest";
import type { SortInput, SortedJob } from "../sort-posting.ts";

export const NOW = new Date("2026-12-10T12:00:00.000Z");

export const BANK: ResumeBank = {
  version: "1.0.0",
  modifiedAt: "2026-11-02",
  location: { city: "Springfield", region: "IL", countryCode: "US" },
  work: [],
  projects: [],
  summaries: [],
  skills: [],
  education: [],
};

export const PICKS = {
  rolesWanted: ["Frontend"],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: ["React"],
  technologiesRuledOut: [],
};

const JOB: SortedJob = {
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
};

export function inputOf(job: Partial<SortedJob> = {}): SortInput {
  return {
    job: { ...JOB, ...job },
    profile: {
      body: "Not sent.",
      minimum_salary_cents: 15_000_000,
      picks: JSON.stringify(PICKS),
    },
    home: { city: "Springfield", region: "IL", country: "United States" },
    bank: BANK,
  };
}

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
      usage: { input_tokens: 2000, output_tokens: 500 },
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
