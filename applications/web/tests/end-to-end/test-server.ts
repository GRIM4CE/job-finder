import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { namedAddresses, wantsNamedAddresses } from "./server-addresses.ts";

export const OWNER_LOGIN = process.env.OWNER_LOGIN ?? "owner@example.com";
export const OTHER_LOGIN = "someone-else@example.com";
export const LOGIN_HEADER = "Tailscale-User-Login";
export const SESSION_COOKIE_NAME = "__Host-jf_session";

export const HTTP_OK = 200;
export const HTTP_FORBIDDEN = 403;
export const HTTP_SERVER_ERROR = 500;

export const OTHER_SITE_ORIGIN = "https://another-site.example";

export const OUTSIDE_REQUESTS = [
  ["another site's Origin", OTHER_SITE_ORIGIN, HTTP_SERVER_ERROR],
  ["no Origin", undefined, HTTP_OK],
] as const;

const REPOSITORY_ROOT = path.join(import.meta.dirname, "..", "..", "..", "..");

// Below the ports macOS and Linux hand out on their own.
const FIRST_CHECKOUT_PORT = 20_000;
const CHECKOUT_PORT_COUNT = 10_000;
const LAST_PORT = 65_535;

// The most servers a run can have, one for each Playwright worker. A checkout's
// block of ports and the room check on E2E_SERVER_PORT count this many.
export const MOST_SERVERS = 4;

// Playwright loads this file in several processes, so the first port comes from
// the checkout's path. It starts a block of ports, so two checkouts share a
// block or never overlap.
function checkoutPort(): number {
  const hash = createHash("sha256").update(REPOSITORY_ROOT).digest();
  const blockCount = CHECKOUT_PORT_COUNT / MOST_SERVERS;
  return (
    FIRST_CHECKOUT_PORT + (hash.readUInt32BE() % blockCount) * MOST_SERVERS
  );
}

function readServerPort(): number {
  const text = process.env.E2E_SERVER_PORT;
  if (text === undefined || text === "") {
    return checkoutPort();
  }
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > LAST_PORT) {
    throw new Error(`E2E_SERVER_PORT is not a port number: ${text}`);
  }
  if (port + MOST_SERVERS - 1 > LAST_PORT) {
    throw new Error(
      `E2E_SERVER_PORT is ${text}, which leaves no room for ${String(MOST_SERVERS)} servers in a row below ${String(LAST_PORT + 1)}.`,
    );
  }
  return port;
}

// The first of the run's ports. Server number N listens on this plus N.
export const SERVER_PORT = readServerPort();

// Playwright sets this in each worker process, and not in the process that
// reads the config first.
const WORKER_NUMBER = Number(process.env.TEST_PARALLEL_INDEX ?? 0);

// The browser opens the server as localhost: WebAuthn takes no IP address as
// the relying party id, and Chromium treats localhost as a secure context, so
// the __Host- cookie works over plain HTTP.
export const SERVER_HOST = "127.0.0.1";

// Locally each server sits behind Portless at a name of its own, so two
// checkouts never share an address. CI and PORTLESS=0 use the ports above.
export const hasNamedAddresses = wantsNamedAddresses(process.env);

export function serverUrl(serverNumber: number): string {
  const named = hasNamedAddresses
    ? namedAddresses(MOST_SERVERS)[serverNumber]
    : null;
  return named ?? `http://localhost:${String(SERVER_PORT + serverNumber)}`;
}

// The first server's start command deletes this folder. Each server keeps its
// data in a folder of its own inside it, and creates the database there.
export const TEST_DATA_FOLDER = path.join(
  import.meta.dirname,
  "..",
  "..",
  "test-data",
);

function serverDataFolder(serverNumber: number): string {
  return path.join(TEST_DATA_FOLDER, String(serverNumber));
}

export function databasePath(serverNumber: number): string {
  return path.join(serverDataFolder(serverNumber), "job-finder.sqlite");
}

// Inside the throwaway folder, so the first server's start command deletes it
// too. A missing folder means no messages.
export function fakeMessagesFolder(serverNumber: number): string {
  return path.join(serverDataFolder(serverNumber), "fake-messages");
}

// The folder the fake board client reads. A missing file means no jobs.
function fakeBoardFolder(serverNumber: number): string {
  return path.join(serverDataFolder(serverNumber), "fake-boards");
}

// The file the fake portfolio client serves. A missing one cannot be reached.
export function fakeResumeFilePath(serverNumber: number): string {
  return path.join(serverDataFolder(serverNumber), "fake-resume.json");
}

export const SERVER_NUMBER = WORKER_NUMBER;
export const SERVER_URL = serverUrl(WORKER_NUMBER);
export const APP_ORIGIN = SERVER_URL;
export const TEST_DATABASE_PATH = databasePath(WORKER_NUMBER);
export const FAKE_MESSAGES_FOLDER = fakeMessagesFolder(WORKER_NUMBER);
const FAKE_BOARD_FILE = path.join(
  fakeBoardFolder(WORKER_NUMBER),
  "himalayas.json",
);
const FAKE_THREAD_FILE = path.join(
  fakeBoardFolder(WORKER_NUMBER),
  "hacker-news.json",
);
const FAKE_COMPANY_BOARDS_FILE = path.join(
  fakeBoardFolder(WORKER_NUMBER),
  "company-boards.json",
);

// The server and the worker both run with this cap.
export const TEST_DAILY_CAP_DOLLARS = 5;

// A made-up key, never a real one.
const TOKEN_KEY_BYTES = 32;
const TEST_TOKEN_KEY_BYTE = 7;
export const TEST_TOKEN_ENC_KEY = Buffer.alloc(
  TOKEN_KEY_BYTES,
  TEST_TOKEN_KEY_BYTE,
).toString("base64");

const FIXTURE_FOLDER = path.join(
  REPOSITORY_ROOT,
  "packages",
  "gmail-client",
  "test-fixtures",
  "alert-emails",
);
const FAILURE_STATUS = 1;

export type WorkerRun = {
  readonly status: number;
  readonly output: string;
};

const WORKER_FILE = path.join(
  REPOSITORY_ROOT,
  "applications",
  "worker",
  "worker.ts",
);
const WORKER_TIMEOUT_MILLISECONDS = 40_000;

function launchWorker(
  argument: "once" | "until-idle",
  environment: Readonly<Record<string, string>>,
): Promise<WorkerRun> {
  const child = spawn(process.execPath, [WORKER_FILE, argument], {
    cwd: REPOSITORY_ROOT,
    env: {
      ...process.env,
      DATABASE_PATH: TEST_DATABASE_PATH,
      TOKEN_ENC_KEY: TEST_TOKEN_ENC_KEY,
      GMAIL_CLIENT: "fake",
      GMAIL_FAKE_MESSAGES_PATH: FAKE_MESSAGES_FOLDER,
      LISTING_CLIENT: "fake",
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: fakeBoardFolder(SERVER_NUMBER),
      CLAUDE_CLIENT: "fake",
      TYPESAFE_CLIENT: "fake",
      MODEL_DAILY_CAP_DOLLARS: String(TEST_DAILY_CAP_DOLLARS),
      ...environment,
    },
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
      if (signal !== null) {
        reject(
          new Error(
            `The worker was stopped after ${String(WORKER_TIMEOUT_MILLISECONDS)} milliseconds. It printed:\n${output}`,
          ),
        );
        return;
      }
      resolve({ status: status ?? FAILURE_STATUS, output });
    });
  });
}

export function runWorkerOnce(
  environment: Readonly<Record<string, string>> = {},
): Promise<WorkerRun> {
  return launchWorker("once", environment);
}

export function launchWorkerUntilIdle(
  environment: Readonly<Record<string, string>> = {},
): Promise<WorkerRun> {
  return launchWorker("until-idle", environment);
}

export function copyAlertEmails(fileNames: readonly string[]): void {
  mkdirSync(FAKE_MESSAGES_FOLDER, { recursive: true });
  for (const fileName of fileNames) {
    copyFileSync(
      path.join(FIXTURE_FOLDER, fileName),
      path.join(FAKE_MESSAGES_FOLDER, fileName),
    );
  }
}

export function copyAlertEmailWith(
  fileName: string,
  from: string,
  to: string,
): void {
  const text = readFileSync(path.join(FIXTURE_FOLDER, fileName), "utf8");
  if (!text.includes(from)) {
    throw new Error(`${fileName} does not hold the text: ${from}`);
  }
  mkdirSync(FAKE_MESSAGES_FOLDER, { recursive: true });
  writeFileSync(
    path.join(FAKE_MESSAGES_FOLDER, fileName),
    text.replaceAll(from, to),
  );
}

export function removeAlertEmails(): void {
  rmSync(FAKE_MESSAGES_FOLDER, { recursive: true, force: true });
  mkdirSync(FAKE_MESSAGES_FOLDER, { recursive: true });
}

// The jobs every search of the fake Himalayas gives from now on.
export function writeFakeBoard(jobs: readonly unknown[]): void {
  mkdirSync(path.dirname(FAKE_BOARD_FILE), { recursive: true });
  writeFileSync(FAKE_BOARD_FILE, JSON.stringify({ jobs }));
}

// The hiring thread the fake Hacker News gives from now on.
export function writeFakeThread(posts: readonly unknown[]): void {
  const thread = {
    objectID: "1",
    title: "Ask HN: Who is hiring? (an invented month)",
    created_at: new Date().toISOString(),
  };
  mkdirSync(path.dirname(FAKE_THREAD_FILE), { recursive: true });
  writeFileSync(
    FAKE_THREAD_FILE,
    JSON.stringify({
      threads: { hits: [thread] },
      items: { [thread.objectID]: { children: posts } },
    }),
  );
}

// The collection of company boards the fake gives from now on, and under each
// row's url the job its company's board gives.
export function writeFakeCompanyBoards(
  rows: readonly unknown[],
  jobs: Readonly<Record<string, unknown>>,
): void {
  mkdirSync(path.dirname(FAKE_COMPANY_BOARDS_FILE), { recursive: true });
  writeFileSync(
    FAKE_COMPANY_BOARDS_FILE,
    JSON.stringify({ lastUpdated: new Date().toISOString(), rows, jobs }),
  );
}

export function removeFakeBoard(): void {
  rmSync(FAKE_BOARD_FILE, { force: true });
  rmSync(FAKE_THREAD_FILE, { force: true });
  rmSync(FAKE_COMPANY_BOARDS_FILE, { force: true });
}
