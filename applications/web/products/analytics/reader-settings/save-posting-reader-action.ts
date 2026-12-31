"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  POSTING_READERS,
  savePostingReader as storePostingReader,
} from "@job-finder/database/posting-reader-queries";
import { revalidatePath } from "next/cache";
import { requireSignedInAction } from "../../../request/signed-in-session";

export async function savePostingReader(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const value = formData.get("reader");
  const reader = POSTING_READERS.find((choice) => choice === value);
  if (reader === undefined) {
    return;
  }
  storePostingReader(getSharedDatabase(process.env), reader, new Date());
  revalidatePath("/settings");
  revalidatePath("/analytics/app-quality");
}
