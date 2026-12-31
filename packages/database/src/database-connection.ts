import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Environment } from "@job-finder/utilities/environment";
import { sendChangeSignal } from "./change-signal.ts";
import { validateDatabaseSettings } from "./database-settings.ts";

export type Database = DatabaseSync;

export const IN_MEMORY_DATABASE = ":memory:";

const BUSY_TIMEOUT_MILLISECONDS = 5000;
const WAL_RETRY_LIMIT_MILLISECONDS = 5000;
const WAL_RETRY_WAIT_MILLISECONDS = 25;
const SQLITE_BUSY_CODE = 5;
const SHARED_DATABASE_KEY = Symbol.for("job-finder.shared-database");

type SharedDatabaseHolder = { [SHARED_DATABASE_KEY]?: Database };

function isDatabaseLocked(error: unknown): boolean {
  return (
    error instanceof Error &&
    "errcode" in error &&
    error.errcode === SQLITE_BUSY_CODE
  );
}

function waitSynchronously(milliseconds: number): void {
  Atomics.wait(
    new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),
    0,
    0,
    milliseconds,
  );
}

// While another process sets WAL mode this fails at once with "database is
// locked", which the busy timeout does not cover, so it is tried again for a
// short while.
function enableWriteAheadLogging(database: Database): void {
  const deadline = Date.now() + WAL_RETRY_LIMIT_MILLISECONDS;
  for (;;) {
    try {
      database.exec("PRAGMA journal_mode = WAL");
      return;
    } catch (error) {
      if (!isDatabaseLocked(error) || Date.now() >= deadline) {
        throw error;
      }
      waitSynchronously(WAL_RETRY_WAIT_MILLISECONDS);
    }
  }
}

export function openDatabase(databasePath: string): Database {
  if (databasePath !== IN_MEMORY_DATABASE) {
    mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const database = new DatabaseSync(databasePath, {
    timeout: BUSY_TIMEOUT_MILLISECONDS,
  });
  enableWriteAheadLogging(database);
  database.exec("PRAGMA foreign_keys = ON");
  return database;
}

// Next.js compiles the proxy, the pages and the route handlers into separate
// bundles that run in one process. globalThis gives them all the same
// connection.
export function getSharedDatabase(environment: Environment): Database {
  const holder = globalThis as SharedDatabaseHolder;
  holder[SHARED_DATABASE_KEY] ??= openDatabase(
    validateDatabaseSettings(environment).databasePath,
  );
  return holder[SHARED_DATABASE_KEY];
}

function isThenable(value: unknown): boolean {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    "then" in value &&
    typeof value.then === "function"
  );
}

// The transaction ends when this returns, so work that returns a promise
// would commit before it finished. The promise is told to ignore its own
// rejection, since the error thrown here is the one that matters.
function runSynchronously<Result>(work: () => Result): Result {
  const result = work();
  if (isThenable(result)) {
    Promise.resolve(result).catch(() => undefined);
    throw new Error(
      "runInTransaction needs work that does not return a promise.",
    );
  }
  return result;
}

function rollBack(database: Database): void {
  try {
    database.exec("ROLLBACK");
  } catch {
    // SQLite may already have ended the transaction. The error that sent us
    // here is the one worth seeing, so this one is dropped.
  }
}

// The rows this connection has inserted, updated or deleted since it opened.
function countChangedRows(database: Database): number {
  const row = database.prepare("SELECT total_changes() AS total").get();
  return (row as { total: number }).total;
}

// Called while a transaction is open, it joins that one, and the outer call
// commits or rolls back. The work must be synchronous. A commit that changed a
// row sends the change signal.
export function runInTransaction<Result>(
  database: Database,
  work: () => Result,
): Result {
  if (database.isTransaction) {
    return runSynchronously(work);
  }
  database.exec("BEGIN IMMEDIATE");
  try {
    const changedBefore = countChangedRows(database);
    const result = runSynchronously(work);
    const hasChangedRows = countChangedRows(database) !== changedBefore;
    database.exec("COMMIT");
    if (hasChangedRows) {
      sendChangeSignal(database);
    }
    return result;
  } catch (error) {
    rollBack(database);
    throw error;
  }
}
