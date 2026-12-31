"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { insertTechnologyPair } from "@job-finder/database/technology-rule-queries";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import {
  isRelation,
  type NameFieldKey,
  readPairFields,
  type TypedPair,
} from "./pair-fields";
import type { AddState } from "./rule-fields";

export type PairState = AddState<TypedPair, NameFieldKey>;

export async function addTechnologyPair(
  _previous: PairState,
  formData: FormData,
): Promise<PairState> {
  const relation = readFormText(formData.get("relation"));
  if ((await requireSignedInAction()) === undefined || !isRelation(relation)) {
    return { isRefused: false };
  }
  const typed = {
    technology: readFormText(formData.get("technology")),
    countsFor: readFormText(formData.get("countsFor")),
    relation,
  };
  const database = getSharedDatabase(process.env);
  const reading = readPairFields(typed, readTechnologyRules(database));
  if (reading.isRefused) {
    return { ...reading, typed };
  }
  insertTechnologyPair(database, reading.pair, new Date().toISOString());
  revalidatePath("/settings/technology-pairs");
  return { isRefused: false };
}
