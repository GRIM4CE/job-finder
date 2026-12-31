"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { addOwnerNote as saveNote } from "@job-finder/database/owner-note-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { refreshJobsPages } from "../views/refresh-jobs-pages";
import { readNoteSubject, readTypedNote } from "./owner-note-words";

export async function addOwnerNote(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const resumeId = readRecordId(formData.get("resumeId"));
  const note = readTypedNote(formData.get("note"));
  const subject = readNoteSubject(
    formData.get("about"),
    formData.get("bankBulletId"),
  );
  if (resumeId !== undefined && note !== undefined && subject !== undefined) {
    saveNote(
      getSharedDatabase(process.env),
      { resumeId, note, ...subject },
      new Date(),
    );
  }
  refreshJobsPages();
}
