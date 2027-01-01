import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { openDatabase } from "@job-finder/database/database-connection";
import {
  MIGRATIONS_FOLDER,
  migrateDatabase,
} from "@job-finder/database/migration-runner";
import { validateGmailSettings } from "@job-finder/gmail-client/gmail-settings";
import { seedBank } from "./seed-bank.ts";
import { scoreBoardJobLow, writeFakeBoards } from "./seed-board-jobs.ts";
import { seedContractPostings } from "./seed-contract-postings.ts";
import { seedDeepReads, seedSkillNames } from "./seed-deep-reads.ts";
import { seedListingTries } from "./seed-listing-tries.ts";
import {
  connectFakeMailAccount,
  copyAlertEmails,
  queueMailCheck,
  runWorkerUntilIdle,
} from "./seed-mail.ts";
import { seedOtherTables, seedProfile } from "./seed-other-tables.ts";
import { seedOwnerNotes } from "./seed-owner-notes.ts";
import { seedProfileFilters } from "./seed-profile-filters.ts";
import { seedReplacedPosting } from "./seed-replaced-posting.ts";
import { seedResumes } from "./seed-resumes.ts";
import { finishWrittenTasks, seedPostings } from "./seed-postings.ts";
import { seedSavedJobs } from "./seed-saved-jobs.ts";

export const DATABASE_FILE_NAME = "job-finder.sqlite";
export const MESSAGES_FOLDER_NAME = "fake-messages";
const BOARD_FOLDER_NAME = "fake-boards";

// What the mail cannot make, added once the worker has read it.
async function seedBesideMail(
  databasePath: string,
  profileVersionId: number,
): Promise<void> {
  const seeded = openDatabase(databasePath);
  try {
    const postings = seedPostings(seeded, profileVersionId);
    const savedPostings = seedSavedJobs(seeded, profileVersionId);
    seedOtherTables(seeded);
    await seedDeepReads(seeded, [...postings, ...savedPostings]);
    await seedResumes(seeded, profileVersionId, savedPostings);
    seedOwnerNotes(seeded);
    seedListingTries(seeded, profileVersionId, new Date());
    finishWrittenTasks(seeded);
    await seedReplacedPosting(seeded, profileVersionId);
    await seedContractPostings(seeded, profileVersionId);
    await seedSkillNames(seeded, new Date());
    scoreBoardJobLow(seeded, profileVersionId);
    await seedProfileFilters(seeded);
  } finally {
    seeded.close();
  }
}

// The folder is deleted first, so a run starts empty. The profile and the bank
// are stored before the worker reads the mail and checks the boards, so their jobs
// are checked against them. Everything the mail cannot make is added afterward.
export async function seedDatabase(
  folder: string,
  tokenKeyBase64: string,
): Promise<void> {
  const { tokenKey } = validateGmailSettings({
    GMAIL_CLIENT: "fake",
    TOKEN_ENC_KEY: tokenKeyBase64,
  });
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const databasePath = path.join(folder, DATABASE_FILE_NAME);
  const messagesFolder = path.join(folder, MESSAGES_FOLDER_NAME);
  const boardFolder = path.join(folder, BOARD_FOLDER_NAME);

  const database = openDatabase(databasePath);
  migrateDatabase(database, MIGRATIONS_FOLDER);
  const profile = seedProfile(database);
  await seedBank(database);
  connectFakeMailAccount(database, tokenKey);
  copyAlertEmails(messagesFolder);
  writeFakeBoards(boardFolder, new Date());
  queueMailCheck(database);
  database.close();

  await runWorkerUntilIdle({
    databasePath,
    messagesFolder,
    boardFolder,
    tokenKey: tokenKeyBase64,
  });

  await seedBesideMail(databasePath, profile.id);
}
