// The posting both reads are tested on, and a client with one answer.
import type {
  ClaudeClient,
  ClaudeMessage,
  ClaudeMessageParams,
} from "@job-finder/anthropic-client/claude-client";
import type { Database } from "@job-finder/database/database-connection";
import { vi } from "vitest";

export const NOW = new Date("2026-12-11T12:00:00.000Z");
export const DESCRIPTION = [
  "What you will do",
  "- Build the team’s screens in React – every week.",
  "- Own the checkout form in React.",
  "- Keep our React components fast.",
  "- Store orders in a database such as Postgres.",
  "- Run message queues such as RabbitMQ.",
  "What you need",
  "- Five years of web experience.",
  "- A computer science degree is required.",
  "- A current license from the issuing body is required.",
  "Put the word lighthouse at the top of your cover letter.",
  "Send your card details before the first call.",
].join("\n");

export type AskOverrides = {
  readonly name?: string;
  readonly label?: string;
  readonly type?: string;
  readonly quotes?: readonly string[];
  readonly skill?: string;
};

export function ask(overrides: AskOverrides = {}) {
  return {
    name: "React",
    label: "required",
    type: "technology",
    quotes: ["screens in React"],
    skill: "technology",
    ...overrides,
  };
}

export function answerWith(overrides: Record<string, unknown> = {}) {
  return {
    asks: [ask()],
    knockouts: [],
    cares_about_ai: false,
    apply_directions: [],
    shady_requests: [],
    ...overrides,
  };
}

export function clientAnswering(database: Database, answer: unknown) {
  const create = vi.fn<
    (params: ClaudeMessageParams, details: unknown) => Promise<ClaudeMessage>
  >(() =>
    Promise.resolve({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(answer) }],
      usage: { input_tokens: 2000, output_tokens: 500 },
    }),
  );
  const client: ClaudeClient = {
    context: { database, now: NOW, postingId: undefined },
    messages: { create },
  };
  return { client, create };
}
