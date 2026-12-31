import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Database } from "@job-finder/database/database-connection";
import { saveMailAccount } from "@job-finder/database/mail-account-queries";
import { queueTask } from "@job-finder/database/task-queries";
import { FAKE_REFRESH_TOKEN } from "@job-finder/gmail-client/fake-gmail-client";
import {
  ALERT_LABEL,
  POLL_MAIL_TASK_KIND,
} from "@job-finder/gmail-client/gmail-client";
import { encryptToken } from "@job-finder/gmail-client/token-encryption";

const REPOSITORY_ROOT = path.join(import.meta.dirname, "..", "..", "..");
const ALERT_FOLDER = path.join(
  REPOSITORY_ROOT,
  "packages",
  "gmail-client",
  "test-fixtures",
  "alert-emails",
);
const WORKER_FILE = path.join(
  REPOSITORY_ROOT,
  "applications",
  "worker",
  "worker.ts",
);
const MESSAGE_EXTENSION = ".eml";
const WORKER_TIMEOUT_MILLISECONDS = 60_000;
const DAILY_CAP_DOLLARS = "5";
const FAILURE_STATUS = 1;

export const FAKE_MAIL_ADDRESS = "owner@example.test";

export function connectFakeMailAccount(
  database: Database,
  tokenKey: Uint8Array,
): void {
  saveMailAccount(database, {
    address: FAKE_MAIL_ADDRESS,
    refreshTokenEnc: encryptToken(FAKE_REFRESH_TOKEN, tokenKey),
    labelFilter: ALERT_LABEL,
    savedAt: new Date().toISOString(),
  });
}

export function copyAlertEmails(messagesFolder: string): void {
  mkdirSync(messagesFolder, { recursive: true });
  for (const fileName of readdirSync(ALERT_FOLDER)) {
    if (fileName.endsWith(MESSAGE_EXTENSION)) {
      copyFileSync(
        path.join(ALERT_FOLDER, fileName),
        path.join(messagesFolder, fileName),
      );
    }
  }
}

export function queueMailCheck(database: Database): void {
  const now = new Date();
  queueTask(database, POLL_MAIL_TASK_KIND, {}, now, now);
}

type WorkerPaths = {
  readonly databasePath: string;
  readonly messagesFolder: string;
  readonly boardFolder: string;
  readonly tokenKey: string;
};

// As the end-to-end tests run the worker, with every client fake.
function fakeEnvironment(paths: WorkerPaths) {
  return {
    ...process.env,
    DATABASE_PATH: paths.databasePath,
    TOKEN_ENC_KEY: paths.tokenKey,
    GMAIL_CLIENT: "fake",
    GMAIL_FAKE_MESSAGES_PATH: paths.messagesFolder,
    LISTING_CLIENT: "fake",
    JOB_BOARD_CLIENT: "fake",
    JOB_BOARD_FAKE_PATH: paths.boardFolder,
    CLAUDE_CLIENT: "fake",
    TYPESAFE_CLIENT: "fake",
    MODEL_DAILY_CAP_DOLLARS: DAILY_CAP_DOLLARS,
  };
}

export function runWorkerUntilIdle(paths: WorkerPaths): Promise<void> {
  const child = spawn(process.execPath, [WORKER_FILE, "until-idle"], {
    cwd: REPOSITORY_ROOT,
    env: fakeEnvironment(paths),
    stdio: ["ignore", "pipe", "pipe"],
    timeout: WORKER_TIMEOUT_MILLISECONDS,
    killSignal: "SIGKILL",
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
  }
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (status, signal) => {
      if (signal === null && (status ?? FAILURE_STATUS) === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `The worker did not finish the seeded mail (status ${String(status)}, signal ${String(signal)}). It printed:\n${output}`,
        ),
      );
    });
  });
}
