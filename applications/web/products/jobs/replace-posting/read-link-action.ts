"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { saveWaitingLink } from "@job-finder/database/owner-listing-queries";
import { redirect } from "next/navigation";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";
import { NOT_A_LINK_LINE } from "./link-words";
import { jobAddressFromForm } from "../views/page-number";
import { readLinkField } from "./replacement-fields";

// Undefined until a press is refused.
export type ReadLinkState =
  { readonly typed: string; readonly message: string } | undefined;

// A job saved, dismissed or filtered since the screen was drawn is left as it
// is. A page goes to the job's page to show what it now is; a pop-up stays.
export async function readLink(
  _state: ReadLinkState,
  formData: FormData,
): Promise<ReadLinkState> {
  const session = await requireSignedInAction();
  const postingId = readRecordId(formData.get("postingId"));
  if (session === undefined || postingId === undefined) {
    return undefined;
  }
  const { typed, link } = readLinkField(formData);
  if (link === undefined) {
    return { typed, message: NOT_A_LINK_LINE };
  }
  const isWaiting = saveWaitingLink(
    getSharedDatabase(process.env),
    postingId,
    link,
    new Date(),
  );
  refreshJobsPages();
  if (!isWaiting && !formData.has("inPlace")) {
    redirect(jobAddressFromForm(postingId, formData, "overview"));
  }
  return undefined;
}
