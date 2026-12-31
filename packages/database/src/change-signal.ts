// The worker and the web app share only the data folder, so a saved change is
// signaled by writing a small file beside the database. It holds no data.
import { closeSync, openSync, watch, writeFileSync } from "node:fs";
import { errorMessage } from "@job-finder/utilities/error-message";
import type { Database } from "./database-connection.ts";

const SIGNAL_FILE_SUFFIX = "-changed";
const SIGNAL_CHARACTER = "1";

// Undefined for a database in memory, which no other process can open.
function signalFileOf(database: Database): string | undefined {
  const databasePath = database.location();
  return databasePath === null
    ? undefined
    : `${databasePath}${SIGNAL_FILE_SUFFIX}`;
}

export function sendChangeSignal(database: Database): void {
  const signalFile = signalFileOf(database);
  if (signalFile === undefined) {
    return;
  }
  try {
    writeFileSync(signalFile, SIGNAL_CHARACTER);
  } catch (error) {
    // The change is saved already, so this must not reach the caller.
    console.error(
      `Job Finder could not send the change signal. ${errorMessage(error)}`,
    );
  }
}

// Returns what stops the watch. onLost means the file is no longer watched.
export function watchChangeSignal(
  database: Database,
  onSignal: () => void,
  onLost: () => void,
): () => void {
  const signalFile = signalFileOf(database);
  if (signalFile === undefined) {
    return () => undefined;
  }
  // "a" makes a missing file and leaves one that exists as it is.
  closeSync(openSync(signalFile, "a"));
  const watcher = watch(signalFile);
  const lose = () => {
    watcher.close();
    onLost();
  };
  watcher.on("change", (eventType) => {
    if (eventType === "change") {
      onSignal();
    } else {
      lose();
    }
  });
  watcher.on("error", lose);
  return () => {
    watcher.close();
  };
}
