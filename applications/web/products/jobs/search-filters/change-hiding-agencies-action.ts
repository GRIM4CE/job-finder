"use server";

import { setHidingAgencies } from "@job-finder/database/search-setting-queries";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { saveHidingChoice } from "./save-hiding-choice";

export async function changeHidingAgencies(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  saveHidingChoice(formData.get("isHidingAgencies"), setHidingAgencies);
}
