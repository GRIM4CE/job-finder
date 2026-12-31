import path from "node:path";
import { readVariable } from "@job-finder/utilities/environment";
import { errorMessage } from "@job-finder/utilities/error-message";
import { DATABASE_FILE_NAME, seedDatabase } from "./seed-database.ts";

const REPOSITORY_ROOT = path.join(import.meta.dirname, "..", "..", "..");
const DEFAULT_FOLDER = path.join(REPOSITORY_ROOT, "tmp", "seeded");
const FAILURE_STATUS = 1;

async function main(): Promise<void> {
  const tokenKey = readVariable(process.env, "TOKEN_ENC_KEY");
  if (tokenKey === "") {
    throw new Error(
      "TOKEN_ENC_KEY is not set. Put it in .env, as the worker needs it too.",
    );
  }
  const folder = DEFAULT_FOLDER;
  await seedDatabase(folder, tokenKey);
  console.log(
    `Seeded invented data into ${path.join(folder, DATABASE_FILE_NAME)}.`,
  );
}

try {
  await main();
} catch (error) {
  console.error(`The seed failed. ${errorMessage(error)}`);
  process.exitCode = FAILURE_STATUS;
}
