"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  type PullOutcome,
  pullResumeBank,
} from "@job-finder/portfolio-client/pull-resume-bank";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function pullBank(): Promise<PullOutcome | undefined> {
  if ((await requireSignedInAction()) === undefined) {
    return undefined;
  }
  const outcome = await pullResumeBank(
    getSharedDatabase(process.env),
    process.env,
    new Date(),
  );
  revalidatePath("/settings/bank-pull");
  return outcome;
}
