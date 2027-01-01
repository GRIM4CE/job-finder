"use server";

import { findBoardFit } from "@job-finder/database/board-fit-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { saveWaitingLink } from "@job-finder/database/owner-listing-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

// The link comes from the kept row, never from the form. A job read since the
// page was drawn has no row, and one saved, dismissed or filtered since is left
// as it is. The owner stays on the job's page either way.
export async function readBoardFit(
  _state: undefined,
  formData: FormData,
): Promise<undefined> {
  const session = await requireSignedInAction();
  const postingId = readRecordId(formData.get("postingId"));
  const fitId = readRecordId(formData.get("fitId"));
  if (session === undefined || postingId === undefined || fitId === undefined) {
    return;
  }
  const database = getSharedDatabase(process.env);
  const fit = findBoardFit(database, postingId, fitId);
  if (fit !== undefined) {
    saveWaitingLink(database, postingId, fit.url, new Date());
  }
  refreshJobsPages();
}
