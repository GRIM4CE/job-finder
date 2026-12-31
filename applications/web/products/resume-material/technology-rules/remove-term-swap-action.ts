"use server";

import { deleteTermSwap } from "@job-finder/database/technology-rule-queries";
import { removeRuleRow } from "./remove-rule-row";

export async function removeTermSwap(formData: FormData): Promise<void> {
  await removeRuleRow(formData, "/settings/term-swaps", deleteTermSwap);
}
