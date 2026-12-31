"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { insertTermSwap } from "@job-finder/database/technology-rule-queries";
import {
  readTechnologyRules,
  type TermSwap,
} from "@job-finder/posting-reading/technology-match";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import type { AddState } from "./rule-fields";
import { readSwapFields, type SwapFieldKey } from "./swap-fields";

export type SwapState = AddState<TermSwap, SwapFieldKey>;

export async function addTermSwap(
  _previous: SwapState,
  formData: FormData,
): Promise<SwapState> {
  if ((await requireSignedInAction()) === undefined) {
    return { isRefused: false };
  }
  const typed = {
    term: readFormText(formData.get("term")),
    equalTerm: readFormText(formData.get("equalTerm")),
  };
  const database = getSharedDatabase(process.env);
  const reading = readSwapFields(typed, readTechnologyRules(database).swaps);
  if (reading.isRefused) {
    return { ...reading, typed };
  }
  insertTermSwap(database, reading.swap, new Date().toISOString());
  revalidatePath("/settings/term-swaps");
  return { isRefused: false };
}
