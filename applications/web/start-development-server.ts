import { spawn } from "node:child_process";

const FAILURE_STATUS = 1;

// Portless gives each worktree its own address. Passkeys and the Origin check
// need APP_ORIGIN to be the address in the browser, so it replaces .env's.
const { PORTLESS_URL } = process.env;
const environment =
  PORTLESS_URL === undefined
    ? process.env
    : { ...process.env, APP_ORIGIN: PORTLESS_URL };

// Next.js listens on every network by default, and DEV_ASSUME_OWNER_LOGIN
// treats whoever connects as the owner.
const server = spawn("next", ["dev", "--hostname", "127.0.0.1"], {
  stdio: "inherit",
  env: environment,
});
server.on("exit", (code) => {
  process.exit(code ?? FAILURE_STATUS);
});

// A stop from Pueue or Worktrunk reaches only this process, and Next.js would
// otherwise keep running on its own.
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
  process.on(signal, () => server.kill(signal));
}
