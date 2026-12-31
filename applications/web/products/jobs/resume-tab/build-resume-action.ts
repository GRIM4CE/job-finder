"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { startResume } from "@job-finder/database/resume-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// A press while a build is under way adds nothing. The budget is ignored only
// for "Build anyway", "Rebuild over budget" and their retry (record 0082).
export async function buildResume(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const savedJobId = readRecordId(formData.get("savedJobId"));
  if (savedJobId !== undefined) {
    startResume(getSharedDatabase(process.env), {
      savedJobId,
      now: new Date(),
      isBudgetIgnored: formData.get("isBudgetIgnored") === "true",
    });
  }
  refreshJobsPages();
}
