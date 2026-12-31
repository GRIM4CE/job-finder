import type { Database } from "@job-finder/database/database-connection";
import {
  type DeepReadKind,
  findDoneDeepRead,
  knockoutsOf,
} from "@job-finder/database/deep-read-queries";
import {
  findKnockoutCheck,
  insertKnockoutCheck,
} from "@job-finder/database/knockout-check-queries";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import { ownerHomeOf } from "@job-finder/portfolio-client/owner-home";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { checkKnockouts } from "@job-finder/posting-reading/knockout-check";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";

type CheckStep = {
  readonly postingId: number;
  readonly textHash: string;
  readonly kind: DeepReadKind;
  readonly description: string;
  readonly isBudgetIgnored: boolean;
  readonly dailyCapDollars: number;
  readonly createTypeSafeClient: TypeSafeClientFactory;
};

// Checks the done read of one kind of the text, once (record 0009). A call that
// throws saves nothing, and the task is tried again. Never call it inside a
// transaction: it waits on the network.
export async function checkPostingKnockouts(
  database: Database,
  now: Date,
  step: CheckStep,
): Promise<void> {
  const { postingId, textHash, kind, description } = step;
  const read = findDoneDeepRead(database, postingId, textHash, kind)?.latest;
  if (
    read === undefined ||
    findKnockoutCheck(database, postingId, textHash, kind) !== undefined ||
    isCallOverBudget(database, now, step)
  ) {
    return;
  }
  const client = step.createTypeSafeClient({ database, now, postingId });
  // The home is the one thing about the owner that goes to Jev (record 0132),
  // and none goes without a country.
  const { country, ...place } = ownerHomeOf(readNewestBank(database));
  const check = await checkKnockouts(client, {
    knockouts: knockoutsOf(read),
    description,
    home: country === undefined ? undefined : { ...place, country },
  });
  insertKnockoutCheck(database, {
    postingId,
    textHash,
    kind,
    createdAt: now.toISOString(),
    ...check,
  });
}
