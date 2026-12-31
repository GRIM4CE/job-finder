// Deletes every passkey and session, so the owner can enroll again after losing
// their passkey (record 0003).
import { existsSync } from "node:fs";
import { openDatabase } from "@job-finder/database/database-connection";
import { validateDatabaseSettings } from "@job-finder/database/database-settings";
import { resetSignIn } from "@job-finder/database/passkey-queries";
import { errorMessage } from "@job-finder/utilities/error-message";

const FAILURE_STATUS = 1;

function main(): void {
  const { databasePath } = validateDatabaseSettings(process.env);
  // openDatabase would create the file, and a wrong path would look reset.
  if (!existsSync(databasePath)) {
    throw new Error(
      `No database file exists at DATABASE_PATH, ${databasePath}.`,
    );
  }
  const database = openDatabase(databasePath);
  try {
    const { passkeyCount, sessionCount } = resetSignIn(database);
    console.log(
      `Passkeys deleted: ${String(passkeyCount)}. Sessions deleted: ${String(sessionCount)}. Open the app to create the first passkey.`,
    );
  } finally {
    database.close();
  }
}

try {
  main();
} catch (error) {
  console.error(`Sign-in was not reset. ${errorMessage(error)}`);
  process.exitCode = FAILURE_STATUS;
}
