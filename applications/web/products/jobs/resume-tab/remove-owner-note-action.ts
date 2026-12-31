"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { removeOwnerNote as deleteNote } from "@job-finder/database/owner-note-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";

export async function removeOwnerNote(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const noteId = readRecordId(formData.get("noteId"));
  if (noteId !== undefined) {
    deleteNote(getSharedDatabase(process.env), noteId);
  }
  refreshJobsPages();
}
