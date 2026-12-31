"use server";

import { setHidingContracts } from "@job-finder/database/search-setting-queries";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { saveHidingChoice } from "./save-hiding-choice";

export async function changeHidingContracts(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  saveHidingChoice(formData.get("isHidingContracts"), setHidingContracts);
}
