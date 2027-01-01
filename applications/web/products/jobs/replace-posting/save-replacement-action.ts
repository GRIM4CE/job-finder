"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { saveOwnerListing } from "@job-finder/database/owner-listing-queries";
import { redirect } from "next/navigation";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { jobAddressFromForm } from "../views/page-number";
import { refreshJobsPages } from "../views/refresh-jobs-pages";
import {
  readReplacementFields,
  type ReplacementFields,
  type ReplacementRefusal,
} from "./replacement-fields";

// Undefined until a press is refused.
export type ReplacementState =
  (ReplacementRefusal & { readonly typed: ReplacementFields }) | undefined;

// A job saved, dismissed or filtered since the screen was drawn is left as it
// is. A page then goes to the job's page, saved or not; a pop-up stays.
export async function saveReplacement(
  _state: ReplacementState,
  formData: FormData,
): Promise<ReplacementState> {
  const session = await requireSignedInAction();
  const postingId = readRecordId(formData.get("postingId"));
  if (session === undefined || postingId === undefined) {
    return undefined;
  }
  const { typed, fields, refusal } = readReplacementFields(formData);
  if (refusal !== undefined) {
    return { ...refusal, typed };
  }
  saveOwnerListing(
    getSharedDatabase(process.env),
    { postingId, url: null, ...fields, readStatus: "typed" },
    new Date(),
  );
  refreshJobsPages();
  if (formData.has("inPlace")) {
    return undefined;
  }
  redirect(jobAddressFromForm(postingId, formData, "overview"));
}
