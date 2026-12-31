"use server";

import {
  getSharedDatabase,
  runInTransaction,
} from "@job-finder/database/database-connection";
import { saveOwnerPhone } from "@job-finder/database/owner-contact-queries";
import {
  findLatestProfileVersion,
  insertProfileVersion,
} from "@job-finder/database/profile-version-queries";
import { queueScoresForUnscoredPostings } from "@job-finder/database/score-queries";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { isProfileUnchanged } from "./profile-change";
import { readMinimumSalary } from "./read-minimum-salary";
import { readPhoneNumber } from "./read-phone-number";
import { readPicks } from "./read-picks";

export async function saveProfile(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const salary = readMinimumSalary(readFormText(formData.get("minimumSalary")));
  // readPicks takes this one's value: here it only refuses the whole save.
  const wanted = readMinimumSalary(readFormText(formData.get("targetSalary")));
  const number = readPhoneNumber(readFormText(formData.get("phoneNumber")));
  if (salary.isRefused || wanted.isRefused || number.isRefused) {
    return;
  }
  const values = {
    minimumSalaryCents: salary.cents,
    picks: readPicks(formData),
  };
  const database = getSharedDatabase(process.env);
  const now = new Date();
  runInTransaction(database, () => {
    saveOwnerPhone(database, number.phone, now);
    if (isProfileUnchanged(findLatestProfileVersion(database), values)) {
      return;
    }
    // The text stays with the versions that have one.
    insertProfileVersion(database, {
      ...values,
      body: "",
      createdAt: now.toISOString(),
    });
    queueScoresForUnscoredPostings(database, now);
  });
  revalidatePath("/profile");
}
