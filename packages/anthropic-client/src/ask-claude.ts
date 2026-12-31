import { recordModelCall } from "@job-finder/database/model-call-queries";
import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import type {
  ClaudeClient,
  ClaudeEffort,
  ClaudeMessage,
  ClaudeMessageParams,
} from "./claude-client.ts";
import {
  assertModelHasPrice,
  callCostMicrodollars,
} from "./anthropic-prices.ts";

export type ClaudeRequest = {
  readonly feature: ModelCallFeature;
  readonly model: string;
  readonly effort: ClaudeEffort;
  readonly maxTokens: number;
  readonly system: string;
  // The start of the user's text, which Anthropic stores in its prompt cache.
  // userText follows it.
  readonly cachedText?: string;
  readonly userText: string;
  readonly schema: Readonly<Record<string, unknown>>;
};

// The call still cost money, so its row is recorded before this is thrown.
export class UnusableAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnusableAnswerError";
  }
}

function contentOf({
  cachedText,
  userText,
}: ClaudeRequest): ClaudeMessageParams["messages"][number]["content"] {
  return cachedText === undefined
    ? userText
    : [
        {
          type: "text",
          text: cachedText,
          cache_control: { type: "ephemeral" },
        },
        { type: "text", text: userText },
      ];
}

function paramsOf(request: ClaudeRequest): ClaudeMessageParams {
  return {
    model: request.model,
    max_tokens: request.maxTokens,
    system: request.system,
    messages: [{ role: "user", content: contentOf(request) }],
    output_config: {
      effort: request.effort,
      format: { type: "json_schema", schema: request.schema },
    },
  };
}

function parsedAnswer(message: ClaudeMessage): unknown {
  if (
    message.stop_reason === "refusal" ||
    message.stop_reason === "max_tokens" ||
    message.stop_reason === "schema_enforcement_failed"
  ) {
    throw new UnusableAnswerError(
      `Claude stopped with ${message.stop_reason}.`,
    );
  }
  const text = message.content.find((block) => block.type === "text")?.text;
  if (text === undefined) {
    throw new UnusableAnswerError("Claude's answer has no text.");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new UnusableAnswerError("Claude's answer is not JSON.");
  }
}

function recordCall(
  { context }: ClaudeClient,
  { feature, model }: ClaudeRequest,
  usage: ClaudeMessage["usage"],
): void {
  const inputTokens = usage.input_tokens;
  const outputTokens = usage.output_tokens;
  const cacheWriteTokens = usage.cache_creation_input_tokens ?? undefined;
  const cacheReadTokens = usage.cache_read_input_tokens ?? undefined;
  recordModelCall(context.database, {
    feature,
    provider: "anthropic",
    model,
    inputTokens,
    outputTokens,
    cacheWriteTokens,
    cacheReadTokens,
    costMicrodollars: callCostMicrodollars(
      model,
      inputTokens,
      outputTokens,
      cacheWriteTokens,
      cacheReadTokens,
    ),
    postingId: context.postingId,
    createdAt: context.now.toISOString(),
  });
}

// An answer that cannot be used still records its model_call row. An error the
// SDK throws records none, because no usage came back. A model with no price
// throws before anything is sent.
export async function askClaude(
  client: ClaudeClient,
  request: ClaudeRequest,
): Promise<unknown> {
  assertModelHasPrice(request.model);
  const message = await client.messages.create(paramsOf(request), {
    feature: request.feature,
  });
  recordCall(client, request, message.usage);
  return parsedAnswer(message);
}
