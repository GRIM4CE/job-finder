import type { Database } from "@job-finder/database/database-connection";
import { vi } from "vitest";
import type {
  ClaudeClient,
  ClaudeMessage,
  ClaudeMessageParams,
} from "../claude-client.ts";

export const NOW = new Date("2026-12-11T12:00:00.000Z");

export function stubClient(
  database: Database,
  replies: readonly (ClaudeMessage | Error)[],
  postingId: number | undefined = undefined,
  now: Date = NOW,
) {
  const queue = [...replies];
  const create = vi.fn<
    (
      params: ClaudeMessageParams,
      details: { feature: string },
    ) => Promise<ClaudeMessage>
  >(() => {
    const next = queue.shift();
    if (next === undefined) {
      return Promise.reject(new Error("The stub has no more replies."));
    }
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  const client: ClaudeClient = {
    context: { database, now, postingId },
    messages: { create },
  };
  return { client, create };
}

export function answerOf(
  answer: unknown,
  overrides: Partial<ClaudeMessage> = {},
): ClaudeMessage {
  return {
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(answer) }],
    usage: { input_tokens: 2000, output_tokens: 500 },
    ...overrides,
  };
}
