"use server";

import { setCompanyAgency } from "@job-finder/database/agency-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { readFormText } from "../../../request/read-form-text";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";
import { readAgencyChoice } from "./agency-choice";

// The page stays where it is, so the tab and the way back to the list stay.
// A value that is not Yes or No, or a posting that does not exist, changes
// nothing.
export async function changeAgency(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const postingId = readRecordId(formData.get("postingId"));
  const isAgency = readAgencyChoice(readFormText(formData.get("isAgency")));
  if (postingId !== undefined && isAgency !== undefined) {
    setCompanyAgency(getSharedDatabase(process.env), {
      postingId,
      isAgency,
      now: new Date().toISOString(),
    });
  }
  refreshJobsPages();
}
