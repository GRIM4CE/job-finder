import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { isObject } from "@job-finder/utilities/type-checks";
import type { JevQuestion, TypeSafeClient } from "./typesafe-client.ts";
import {
  assertTypeSafeModelHasPrice,
  typesafeCostMicrodollars,
} from "./typesafe-prices.ts";

export type JevAsk<QuestionId extends string> = {
  readonly feature: ModelCallFeature;
  readonly model: string;
  readonly state: unknown;
  readonly questions: Readonly<Record<QuestionId, JevQuestion>>;
};

export type JevAnswers<QuestionId extends string> = {
  readonly model: string;
  readonly answers: Readonly<Record<QuestionId, number>>;
};

export type Usage = {
  readonly inputTokens: number;
  readonly outputTokens: number;
};

export function readJevResponse<QuestionId extends string>(
  body: unknown,
  ids: readonly QuestionId[],
): JevAnswers<QuestionId> & Usage {
  if (!isObject(body) || typeof body.model !== "string") {
    throw new Error("The TypeSafe response has no model.");
  }
  const { usage, answers: given } = body;
  if (
    !isObject(usage) ||
    typeof usage.input_tokens !== "number" ||
    typeof usage.output_tokens !== "number"
  ) {
    throw new Error("The TypeSafe response has no token counts.");
  }
  const answers = {} as Record<QuestionId, number>;
  for (const id of ids) {
    const answer = isObject(given) ? given[id] : undefined;
    if (!isObject(answer) || typeof answer.noul !== "number") {
      throw new Error(`The TypeSafe answer to "${id}" has no probability.`);
    }
    answers[id] = answer.noul;
  }
  return {
    model: body.model,
    answers,
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
  };
}

// A call that fails records no model_call row. A model with no price throws
// before anything is sent.
export async function askJev<QuestionId extends string>(
  client: TypeSafeClient,
  request: JevAsk<QuestionId>,
): Promise<JevAnswers<QuestionId>> {
  assertTypeSafeModelHasPrice(request.model);
  const body = await client.systemOne.ask(
    {
      model: request.model,
      state: request.state,
      questions: request.questions,
    },
    { feature: request.feature },
  );
  const { model, answers, inputTokens, outputTokens } = readJevResponse(
    body,
    Object.keys(request.questions) as QuestionId[],
  );
  recordModelCall(client.context.database, {
    feature: request.feature,
    provider: "typesafe",
    model,
    inputTokens,
    outputTokens,
    costMicrodollars: typesafeCostMicrodollars(model, inputTokens),
    postingId: client.context.postingId,
    createdAt: client.context.now.toISOString(),
  });
  return { model, answers };
}
