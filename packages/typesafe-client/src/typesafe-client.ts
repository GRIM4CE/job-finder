import { post } from "@job-finder/http-client/send-request";
import type { Database } from "@job-finder/database/database-connection";
import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import { createFakeTypeSafeClient } from "./fake-typesafe-client.ts";
import type { TypeSafeSettings } from "./typesafe-settings.ts";

// Jev answers with the probability that the statement is true.
export type JevQuestion = {
  readonly type: "noul";
  readonly instructions: string;
  readonly criteria: {
    readonly true: string;
    readonly false: string;
  };
};

export type JevRequest = {
  readonly model: string;
  readonly state: unknown;
  readonly questions: Readonly<Record<string, JevQuestion>>;
};

// The endpoint has no place for these beside a request. The fake client answers
// by feature.
export type TypeSafeCallDetails = { readonly feature: ModelCallFeature };

export type TypeSafeCallContext = {
  readonly database: Database;
  readonly now: Date;
  readonly postingId: number | undefined;
};

// Built for each task, because askJev records the cost log row from its
// context. Tests never call TypeSafe (record 0014): they use the fake client.
export type TypeSafeClient = {
  readonly context: TypeSafeCallContext;
  readonly systemOne: {
    ask(request: JevRequest, details: TypeSafeCallDetails): Promise<unknown>;
  };
};

export type TypeSafeClientFactory = (
  context: TypeSafeCallContext,
) => TypeSafeClient;

const ENDPOINT = "https://api.typesafe.ai/v1/systemone";
const REQUEST_TIMEOUT_MILLISECONDS = 30_000;
const LONGEST_ERROR_TEXT = 500;

// The key goes only in the request's Authorization header.
export async function sendToTypeSafe(
  apiKey: string,
  request: JevRequest,
): Promise<unknown> {
  const response = await post(ENDPOINT, request, {
    bearerToken: apiKey,
    timeoutMilliseconds: REQUEST_TIMEOUT_MILLISECONDS,
  });
  if (!response.isSuccess) {
    const detail = response.body.slice(0, LONGEST_ERROR_TEXT);
    throw new Error(`TypeSafe returned ${String(response.status)}: ${detail}`);
  }
  if (response.json === undefined) {
    throw new Error("TypeSafe's answer was not JSON.");
  }
  return response.json;
}

export function createRealTypeSafeClient(
  apiKey: string,
  context: TypeSafeCallContext,
): TypeSafeClient {
  return {
    context,
    systemOne: { ask: (request) => sendToTypeSafe(apiKey, request) },
  };
}

export function chooseTypeSafeClient(
  settings: TypeSafeSettings,
): TypeSafeClientFactory {
  if (settings.typesafeClient === "fake") {
    return createFakeTypeSafeClient;
  }
  return (context) => createRealTypeSafeClient(settings.apiKey, context);
}
