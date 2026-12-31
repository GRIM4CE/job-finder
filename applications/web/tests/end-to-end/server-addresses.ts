import { execFileSync } from "node:child_process";
import path from "node:path";

const WEB_FOLDER = path.join(import.meta.dirname, "..", "..");
export const PORTLESS_BINARY = path.join(
  WEB_FOLDER,
  "node_modules",
  ".bin",
  "portless",
);

// The same proxy `pnpm dev` starts: plain HTTP, without administrator rights.
export const PORTLESS_ENVIRONMENT = { PORTLESS_UNPRIVILEGED: "1" } as const;

// Playwright loads the test files in worker processes it starts later, which
// inherit this, so only the first process asks Portless.
const ADDRESSES_VARIABLE = "E2E_SERVER_ADDRESSES";

export function wantsNamedAddresses(
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  const isCi = (environment.CI ?? "") !== "";
  return !isCi && environment.PORTLESS !== "0";
}

export function portlessName(serverNumber: number): string {
  return `e2e-${String(serverNumber)}.job-finder`;
}

function runPortless(commandArguments: readonly string[]): string {
  return execFileSync(PORTLESS_BINARY, commandArguments, {
    cwd: WEB_FOLDER,
    encoding: "utf8",
    env: { ...process.env, ...PORTLESS_ENVIRONMENT },
  });
}

// `get` guesses the proxy's port unless the proxy is running, and with
// PORTLESS_UNPRIVILEGED set it guesses wrong, so the proxy starts first.
function askPortless(name: string): string {
  const output = execFileSync(PORTLESS_BINARY, ["get", name, "--json"], {
    cwd: WEB_FOLDER,
    encoding: "utf8",
  });
  const { url } = JSON.parse(output) as { url?: unknown };
  if (typeof url !== "string") {
    throw new Error(`Portless gave no address for ${name}: ${output}`);
  }
  return url;
}

export function namedAddresses(serverCount: number): readonly string[] {
  const cached = process.env[ADDRESSES_VARIABLE];
  if (cached !== undefined && cached !== "") {
    return JSON.parse(cached) as string[];
  }
  runPortless(["proxy", "start", "--unprivileged"]);
  const addresses = Array.from({ length: serverCount }, (_, serverNumber) =>
    askPortless(portlessName(serverNumber)),
  );
  process.env[ADDRESSES_VARIABLE] = JSON.stringify(addresses);
  return addresses;
}
