import Anthropic from "@anthropic-ai/sdk";
import type { Database } from "@job-finder/database/database-connection";
import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import { createFakeClaudeClient } from "./fake-claude-client.ts";
import type { AnthropicSettings } from "./anthropic-settings.ts";

export type ClaudeEffort = "low" | "medium" | "high" | "xhigh" | "max";

type ClaudeTextBlock = {
  readonly type: "text";
  readonly text: string;
  readonly cache_control?: { readonly type: "ephemeral" };
};

// Thinking is left unset, which is the model's default.
export type ClaudeMessageParams = {
  readonly model: string;
  readonly max_tokens: number;
  readonly system: string;
  readonly messages: { role: "user"; content: string | ClaudeTextBlock[] }[];
  readonly output_config: {
    readonly effort: ClaudeEffort;
    readonly format: {
      readonly type: "json_schema";
      readonly schema: Readonly<Record<string, unknown>>;
    };
  };
};

// Only the part of the SDK's Message that askClaude reads.
export type ClaudeMessage = {
  readonly stop_reason: string | null;
  readonly content: readonly {
    readonly type: string;
    readonly text?: string;
  }[];
  readonly usage: {
    readonly input_tokens: number;
    readonly output_tokens: number;
    readonly cache_creation_input_tokens?: number | null;
    readonly cache_read_input_tokens?: number | null;
  };
};

// The SDK has no place for these beside a request. The fake client answers by
// feature.
export type ClaudeCallDetails = { readonly feature: ModelCallFeature };

export type ClaudeCallContext = {
  readonly database: Database;
  readonly now: Date;
  readonly postingId: number | undefined;
};

// Built for each task, because askClaude records the cost log row from its
// context. Tests never call Anthropic: they use the fake client.
export type ClaudeClient = {
  readonly context: ClaudeCallContext;
  readonly messages: {
    create(
      params: ClaudeMessageParams,
      details: ClaudeCallDetails,
    ): Promise<ClaudeMessage>;
  };
};

export type ClaudeClientFactory = (context: ClaudeCallContext) => ClaudeClient;

// For one try: the SDK's own two retries stay as they are.
const REQUEST_TIMEOUT_MILLISECONDS = 240_000;

// Only what the real client uses, so a test can stand in for it.
export type ClaudeSdk = {
  readonly messages: {
    create(params: ClaudeMessageParams): Promise<ClaudeMessage>;
  };
};

// The key is held by the SDK and never leaves it.
export function createRealClaudeClient(
  sdk: ClaudeSdk,
  context: ClaudeCallContext,
): ClaudeClient {
  return {
    context,
    messages: { create: (params) => sdk.messages.create(params) },
  };
}

// The real client shares one SDK between tasks; the fake one never reads the
// key.
export function chooseClaudeClient(
  settings: AnthropicSettings,
): ClaudeClientFactory {
  if (settings.claudeClient === "fake") {
    return createFakeClaudeClient;
  }
  const sdk = new Anthropic({
    apiKey: settings.apiKey,
    timeout: REQUEST_TIMEOUT_MILLISECONDS,
  });
  return (context) => createRealClaudeClient(sdk, context);
}
