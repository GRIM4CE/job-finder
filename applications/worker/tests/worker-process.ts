import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase } from "@job-finder/database/database-connection";
import { saveMailAccount } from "@job-finder/database/mail-account-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { queueTask } from "@job-finder/database/task-queries";
import {
  MIGRATIONS_FOLDER,
  migrateDatabase,
} from "@job-finder/database/migration-runner";
import { ALERT_LABEL } from "@job-finder/gmail-client/gmail-client";
import { FAKE_REFRESH_TOKEN } from "@job-finder/gmail-client/fake-gmail-client";
import { encryptToken } from "@job-finder/gmail-client/token-encryption";
import { RECEIVED_AT, TOKEN_KEY } from "./message-state.ts";

export const WORKER = path.join(import.meta.dirname, "..", "worker.ts");

export type WorkerFolder = {
  readonly folder: string;
  readonly messagesFolder: string;
  readonly databasePath: string;
};

export function createWorkerFolder(): WorkerFolder {
  const folder = mkdtempSync(path.join(tmpdir(), "job-finder-worker-"));
  const messagesFolder = path.join(folder, "messages");
  mkdirSync(messagesFolder);
  const databasePath = path.join(folder, "test.sqlite");
  const database = openDatabase(databasePath);
  migrateDatabase(database, MIGRATIONS_FOLDER);
  saveMailAccount(database, {
    address: "owner@example.test",
    refreshTokenEnc: encryptToken(FAKE_REFRESH_TOKEN, TOKEN_KEY),
    labelFilter: ALERT_LABEL,
    savedAt: RECEIVED_AT,
  });
  database.close();
  return { folder, messagesFolder, databasePath };
}

export function removeWorkerFolder(worker: WorkerFolder): void {
  rmSync(worker.folder, { recursive: true, force: true });
}

export function workerEnvironment(worker: WorkerFolder) {
  return {
    PATH: process.env.PATH,
    DATABASE_PATH: worker.databasePath,
    TOKEN_ENC_KEY: Buffer.from(TOKEN_KEY).toString("base64"),
    GMAIL_CLIENT: "fake",
    GMAIL_FAKE_MESSAGES_PATH: worker.messagesFolder,
    LISTING_CLIENT: "fake",
    JOB_BOARD_CLIENT: "fake",
    CLAUDE_CLIENT: "fake",
    TYPESAFE_CLIENT: "fake",
  };
}

// Each is a posting with a filter_posting task due.
export function queueFilterTasks(worker: WorkerFolder, count: number): void {
  const database = openDatabase(worker.databasePath);
  const now = new Date(RECEIVED_AT);
  for (let index = 0; index < count; index += 1) {
    const { id } = insertPosting(database, {
      canonicalKey: `posting-${String(index)}`,
      title: "Platform Engineer",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: RECEIVED_AT,
      lastSeenAt: RECEIVED_AT,
    });
    queueTask(database, "filter_posting", { postingId: id }, now, now);
  }
  database.close();
}

export function doneFilterTasks(worker: WorkerFolder): number {
  const database = openDatabase(worker.databasePath);
  const row = database
    .prepare(
      "SELECT count(*) AS done FROM task WHERE kind = 'filter_posting' AND status = 'done'",
    )
    .get() as { done: number };
  database.close();
  return row.done;
}
