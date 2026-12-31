"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { setHidingAgencies } from "@job-finder/database/search-setting-queries";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";
import { readHidingChoice } from "./hiding-agencies";

// It stores the state the switch was set to, not the opposite of the stored
// one, so a press that arrives twice changes nothing. A value that is not on or
// off changes nothing.
export async function changeHidingAgencies(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const isHiding = readHidingChoice(
    readFormText(formData.get("isHidingAgencies")),
  );
  if (isHiding !== undefined) {
    setHidingAgencies(getSharedDatabase(process.env), isHiding);
  }
  refreshJobsPages();
}
