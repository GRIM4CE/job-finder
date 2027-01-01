"use server";

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { setListSort } from "@job-finder/database/list-sort-queries";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { findJobsSort } from "../views/jobs-sort";
import { findJobsView, sectionOfView } from "../views/jobs-views";
import { viewAddress } from "../views/page-number";

// Another order has other pages, so a pick opens the list's first, in place of
// the page it was made on. A list or a sort that is not one changes nothing.
export async function changeListSort(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const view = findJobsView(readFormText(formData.get("view")));
  const sort = findJobsSort(readFormText(formData.get("sort")));
  if (view === undefined || sort === undefined) {
    return;
  }
  setListSort(getSharedDatabase(process.env), sectionOfView(view), sort);
  revalidatePath("/");
  redirect(viewAddress(view), RedirectType.replace);
}
