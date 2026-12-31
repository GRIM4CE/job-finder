"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { saveWeeklyGoal as storeWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { readWeeklyGoalField } from "./weekly-goal-field";

export async function saveWeeklyGoal(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const reading = readWeeklyGoalField(readFormText(formData.get("goal")));
  if (reading.isRefused) {
    return;
  }
  storeWeeklyGoal(getSharedDatabase(process.env), reading.goal);
  revalidatePath("/settings");
  revalidatePath("/analytics");
}
