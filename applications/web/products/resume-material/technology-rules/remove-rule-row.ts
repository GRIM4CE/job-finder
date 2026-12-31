import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";

// What a Remove press does on a page of rules: the row goes, and the page at
// this path is drawn again.
export async function removeRuleRow(
  formData: FormData,
  path: string,
  deleteRow: (database: Database, id: number) => void,
): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const id = Number(readFormText(formData.get("id")));
  deleteRow(getSharedDatabase(process.env), id);
  revalidatePath(path);
}
