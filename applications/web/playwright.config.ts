import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import {
  databasePath,
  fakeMessagesFolder,
  fakeResumeFilePath,
  hasNamedAddresses,
  LOGIN_HEADER,
  MOST_SERVERS,
  OWNER_LOGIN,
  SERVER_HOST,
  SERVER_PORT,
  SERVER_URL,
  serverUrl,
  TEST_DAILY_CAP_DOLLARS,
  TEST_DATA_FOLDER,
  TEST_TOKEN_ENC_KEY,
} from "./tests/end-to-end/test-server.ts";
import {
  PORTLESS_BINARY,
  PORTLESS_ENVIRONMENT,
  portlessName,
} from "./tests/end-to-end/server-addresses.ts";
import {
  STANDALONE_SERVER_FOLDER,
  STANDALONE_STATIC_FOLDER,
} from "./standalone-output.ts";

const STARTUP_TIMEOUT_MILLISECONDS = 60_000;

// Above the worker's own limit in test-server.ts, so that a slow worker fails
// its test with the worker's message.
const TEST_TIMEOUT_MILLISECONDS = 60_000;

// No page, new tabs included, reaches an address outside this machine.
const NO_OUTSIDE_HOSTS_ARGUMENT =
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost";

// One server starts for each. A command line that asks for more workers is not
// supported: a worker with no server of its own would fail.
const LOCAL_WORKER_COUNT = MOST_SERVERS;
const CI_WORKER_COUNT = 2;
const WORKER_COUNT = process.env.CI ? CI_WORKER_COUNT : LOCAL_WORKER_COUNT;

// The standalone build leaves out `.next/static`, so it is copied beside the
// server first. Playwright starts the entries in order and waits for each to
// answer, so only the first may clear the data and copy the files.
const START_STANDALONE_SERVER = [
  `cd "${STANDALONE_SERVER_FOLDER}"`,
  "exec node server.js",
];

// Portless runs from this folder, where its settings are, and picks the port.
function startNamedServer(serverNumber: number): string[] {
  const server = path.join(STANDALONE_SERVER_FOLDER, "server.js");
  return [
    `exec "${PORTLESS_BINARY}" run --name ${portlessName(serverNumber)} node "${server}"`,
  ];
}

// Playwright's default kill leaves the server under Portless running.
const NAMED_SHUTDOWN = { signal: "SIGTERM", timeout: 10_000 } as const;
const PREPARE_STANDALONE_SERVER = [
  `rm -rf "${TEST_DATA_FOLDER}"`,
  `rm -rf "${STANDALONE_STATIC_FOLDER}"`,
  `cp -R .next/static "${STANDALONE_STATIC_FOLDER}"`,
];

function webServerEntry(serverNumber: number) {
  const start = hasNamedAddresses
    ? startNamedServer(serverNumber)
    : START_STANDALONE_SERVER;
  const prepare = serverNumber === 0 ? PREPARE_STANDALONE_SERVER : [];
  const createDataFolder = `mkdir -p "${TEST_DATA_FOLDER}"`;
  const steps = [...prepare, createDataFolder, ...start];
  const log = path.join(TEST_DATA_FOLDER, `server-${String(serverNumber)}.log`);
  const port: Record<string, string> = hasNamedAddresses
    ? {}
    : { PORT: String(SERVER_PORT + serverNumber) };
  return {
    // The tests cause errors on purpose, so what a server prints goes to its
    // log, out of the results. The redirect binds to the last step only.
    command: `${steps.join(" && ")} >"${log}" 2>&1`,
    url: serverUrl(serverNumber),
    reuseExistingServer: false,
    timeout: STARTUP_TIMEOUT_MILLISECONDS,
    ...(hasNamedAddresses ? { gracefulShutdown: NAMED_SHUTDOWN } : {}),
    env: {
      ...PORTLESS_ENVIRONMENT,
      ...port,
      NODE_ENV: "production",
      HOSTNAME: SERVER_HOST,
      OWNER_LOGIN,
      DEV_ASSUME_OWNER_LOGIN: "false",
      DATABASE_PATH: databasePath(serverNumber),
      APP_ORIGIN: serverUrl(serverNumber),
      TOKEN_ENC_KEY: TEST_TOKEN_ENC_KEY,
      GMAIL_CLIENT: "fake",
      GMAIL_FAKE_MESSAGES_PATH: fakeMessagesFolder(serverNumber),
      CLAUDE_CLIENT: "fake",
      TYPESAFE_CLIENT: "fake",
      PORTFOLIO_CLIENT: "fake",
      PORTFOLIO_FAKE_FILE_PATH: fakeResumeFilePath(serverNumber),
      MODEL_DAILY_CAP_DOLLARS: String(TEST_DAILY_CAP_DOLLARS),
    },
  };
}

export default defineConfig({
  testDir: "tests/end-to-end",
  // That test needs the container `pnpm test:image` starts.
  testIgnore: "**/tests/end-to-end/image/**",
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  workers: WORKER_COUNT,
  reporter: "list",
  timeout: TEST_TIMEOUT_MILLISECONDS,
  // Sent as Tailscale does. A file whose tests send another login, or none,
  // sets extraHTTPHeaders for itself.
  use: {
    baseURL: SERVER_URL,
    extraHTTPHeaders: { [LOGIN_HEADER]: OWNER_LOGIN },
    trace: "retain-on-failure",
    launchOptions: { args: [NO_OUTSIDE_HOSTS_ARGUMENT] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: Array.from({ length: WORKER_COUNT }, (_, serverNumber) =>
    webServerEntry(serverNumber),
  ),
});
