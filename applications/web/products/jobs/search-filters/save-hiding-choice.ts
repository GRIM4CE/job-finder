import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { readFormText } from "../../../request/read-form-text";
import { refreshJobsPages } from "../views/refresh-jobs-pages";
import { readHidingChoice } from "./hiding-agencies";

// For a switch's server action, after its sign-in check. It stores the state
// the switch was set to, not the opposite of the stored one, so a press that
// arrives twice changes nothing. A value that is not on or off changes nothing.
export function saveHidingChoice(
  value: FormDataEntryValue | null,
  store: (database: Database, isHiding: boolean) => void,
): void {
  const isHiding = readHidingChoice(readFormText(value));
  if (isHiding !== undefined) {
    store(getSharedDatabase(process.env), isHiding);
  }
  refreshJobsPages();
}
