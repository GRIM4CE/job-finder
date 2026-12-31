// A saved job with a resume to build, for the tests of the build.
import type { Database } from "@job-finder/database/database-connection";
import { findShownResume } from "@job-finder/database/resume-queries";
import { savePosting } from "@job-finder/database/save-posting";
import { NOW } from "./listing-state.ts";
import { addPassed, addProfileAndBank } from "./replaced-state.ts";

// A posting with a bank copy to build from, saved the way the app saves one.
export function saveWithBank(database: Database, description: string) {
  addProfileAndBank(database);
  const postingId = addPassed(database, { description });
  const saved = savePosting(database, postingId, NOW);
  if (saved === undefined) {
    throw new Error("the posting was not saved");
  }
  return saved;
}

export function resumeOf(database: Database, savedJobId: number) {
  return findShownResume(database, savedJobId)?.newest;
}

export function statusOf(database: Database, savedJobId: number): unknown {
  return database
    .prepare("SELECT status FROM saved_job WHERE id = ?")
    .get(savedJobId)?.status;
}
