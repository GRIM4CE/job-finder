import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { openDatabase } from "@job-finder/database/database-connection";
import { insertPasskey } from "@job-finder/database/passkey-queries";
import { insertSession } from "@job-finder/database/session-queries";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { RECEIVED_AT } from "./message-state.ts";
import {
  createWorkerFolder,
  removeWorkerFolder,
  type WorkerFolder,
} from "./worker-process.ts";

const COMMAND = path.join(import.meta.dirname, "..", "reset-sign-in.ts");
const FAILURE_STATUS = 1;

let worker: WorkerFolder;

beforeEach(() => {
  worker = createWorkerFolder();
});

afterEach(() => {
  removeWorkerFolder(worker);
});

function run(databasePath: string | undefined) {
  return spawnSync(process.execPath, [COMMAND], {
    env: { PATH: process.env.PATH, DATABASE_PATH: databasePath },
    encoding: "utf8",
  });
}

function lineFor(passkeyCount: number, sessionCount: number): string {
  return `Passkeys deleted: ${String(passkeyCount)}. Sessions deleted: ${String(sessionCount)}. Open the app to create the first passkey.\n`;
}

function addOnePasskeyWithTwoSessions(): void {
  const database = openDatabase(worker.databasePath);
  const passkey = insertPasskey(database, {
    credentialId: "made-up-credential",
    publicKey: new Uint8Array([1, 2, 3]),
    signCount: 0,
    transports: ["internal"],
    name: "Made-up passkey",
    createdAt: RECEIVED_AT,
  });
  for (const tokenHash of ["first", "second"]) {
    insertSession(database, {
      tokenHash,
      passkeyId: passkey.id,
      createdAt: RECEIVED_AT,
      expiresAt: RECEIVED_AT,
    });
  }
  database.close();
}

describe("reset sign-in command", () => {
  test("exits 1 and says that DATABASE_PATH is not set", () => {
    const { status, stderr } = run(undefined);

    expect(status).toBe(FAILURE_STATUS);
    expect(stderr.trimEnd().split("\n")).toEqual([
      expect.stringContaining("DATABASE_PATH is not set."),
    ]);
  });

  test("exits 1 and creates no file when none is at the path", () => {
    const missingPath = path.join(worker.folder, "missing.sqlite");

    const { status, stderr } = run(missingPath);

    expect(status).toBe(FAILURE_STATUS);
    expect(stderr.trimEnd().split("\n")).toEqual([
      expect.stringContaining("No database file exists"),
    ]);
    expect(existsSync(missingPath)).toBe(false);
  });

  test("exits 0 and prints how many passkeys and sessions it deleted", () => {
    addOnePasskeyWithTwoSessions();

    const { status, stdout } = run(worker.databasePath);

    expect(status).toBe(0);
    expect(stdout).toBe(lineFor(1, 2));
  });

  test("run a second time, exits 0 and prints two zeros", () => {
    addOnePasskeyWithTwoSessions();
    run(worker.databasePath);

    const { status, stdout } = run(worker.databasePath);

    expect(status).toBe(0);
    expect(stdout).toBe(lineFor(0, 0));
  });
});
