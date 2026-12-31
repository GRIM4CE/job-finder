"use server";

import { deleteTechnologyPair } from "@job-finder/database/technology-rule-queries";
import { removeRuleRow } from "./remove-rule-row";

export async function removeTechnologyPair(formData: FormData): Promise<void> {
  await removeRuleRow(
    formData,
    "/settings/technology-pairs",
    deleteTechnologyPair,
  );
}
