import { askJev, type JevAsk } from "@job-finder/typesafe-client/ask-jev";
import type { TypeSafeClient } from "@job-finder/typesafe-client/typesafe-client";

// A probability at or above this is Yes. A lower one is No, because a wrong
// mark costs more than a missed one.
const SURE_CUT_OFF = 0.9;

export async function isSureYes<QuestionId extends string>(
  client: TypeSafeClient,
  request: JevAsk<QuestionId>,
  id: QuestionId,
): Promise<boolean> {
  const { answers } = await askJev(client, request);
  return answers[id] >= SURE_CUT_OFF;
}
