import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as changeSignal from "../change-signal.ts";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
  runInTransaction,
} from "../database-connection.ts";
import { readChangeMark } from "../jobs/change-mark-queries.ts";
import { claimDueTask, completeTask, queueTask } from "../mail/task-queries.ts";
import { MIGRATIONS_FOLDER, migrateDatabase } from "../migration-runner.ts";

// Counts the signals sent, and sends each as usual.
vi.mock("../change-signal.ts", async (importOriginal) => {
  const original = await importOriginal<typeof changeSignal>();
  return {
    ...original,
    sendChangeSignal: vi.fn(original.sendChangeSignal),
  };
});

const { sendChangeSignal, watchChangeSignal } = changeSignal;
// Long enough for a watcher to be woken, were it still watching.
const QUIET_MILLISECONDS = 200;

let folder: string;
let signalFile: string;
let database: Database;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-signal-"));
  const databasePath = path.join(folder, "job-finder.sqlite");
  signalFile = `${databasePath}-changed`;
  database = openDatabase(databasePath);
  database.exec("CREATE TABLE thing (id INTEGER)");
  vi.mocked(sendChangeSignal).mockClear();
});

afterEach(() => {
  database.close();
  rmSync(folder, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// macOS starts a watch on the event loop's next turn, not at once.
async function startWatching(onSignal: () => void, onLost: () => void) {
  const stop = watchChangeSignal(database, onSignal, onLost);
  await delay(QUIET_MILLISECONDS);
  return stop;
}

function addThing(): void {
  database.exec("INSERT INTO thing VALUES (1)");
}

function things(): unknown {
  return database.prepare("SELECT count(*) AS total FROM thing").get();
}

describe("the change signal of runInTransaction", () => {
  test("is sent once after a commit that changed a row", () => {
    runInTransaction(database, () => {
      addThing();
      addThing();
    });

    expect(sendChangeSignal).toHaveBeenCalledTimes(1);
    expect(existsSync(signalFile)).toBe(true);
  });

  test("is not sent after a commit that changed nothing", () => {
    runInTransaction(database, () => {
      things();
      database.exec("DELETE FROM thing");
    });

    expect(sendChangeSignal).not.toHaveBeenCalled();
    expect(existsSync(signalFile)).toBe(false);
  });

  test("is not sent after a rollback", () => {
    expect(() =>
      runInTransaction(database, () => {
        addThing();
        throw new Error("stop");
      }),
    ).toThrow("stop");

    expect(sendChangeSignal).not.toHaveBeenCalled();
  });

  test("is not sent from a transaction inside another, only by the outer one", () => {
    runInTransaction(database, () => {
      runInTransaction(database, addThing);
      expect(sendChangeSignal).not.toHaveBeenCalled();
    });

    expect(sendChangeSignal).toHaveBeenCalledTimes(1);
  });

  test("throws nothing when it cannot be written, and the change stays saved", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mkdirSync(signalFile);

    runInTransaction(database, addThing);

    expect(things()).toEqual({ total: 1 });
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("could not send the change signal"),
    );
  });

  test("is sent when a task is done", () => {
    migrateDatabase(database, MIGRATIONS_FOLDER);
    const now = new Date();
    queueTask(database, "build_resume", {}, now, now);
    const task = claimDueTask(database, now, ["build_resume"]);
    vi.mocked(sendChangeSignal).mockClear();

    completeTask(database, task ?? { id: 0, attempts: 0 }, now);

    expect(sendChangeSignal).toHaveBeenCalledTimes(1);
  });

  test("is left out for a database in memory, which is not watched either", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const inMemory = openDatabase(IN_MEMORY_DATABASE);
    const onSignal = vi.fn();

    const stop = watchChangeSignal(inMemory, onSignal, onSignal);
    await delay(QUIET_MILLISECONDS);
    inMemory.exec("CREATE TABLE thing (id INTEGER)");
    runInTransaction(inMemory, () => {
      inMemory.exec("INSERT INTO thing VALUES (1)");
    });
    await delay(QUIET_MILLISECONDS);
    stop();
    inMemory.close();

    expect(onSignal).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });
});

describe("watchChangeSignal", () => {
  test("is called for a change through another connection, which it can read by then, and not once stopped", async () => {
    migrateDatabase(database, MIGRATIONS_FOLDER);
    const other = openDatabase(path.join(folder, "job-finder.sqlite"));
    const marks: string[] = [];
    const markBefore = readChangeMark(database);
    const stop = await startWatching(
      () => marks.push(readChangeMark(database)),
      () => {},
    );
    const now = new Date();

    queueTask(other, "build_resume", {}, now, now);
    await vi.waitFor(() => {
      expect(marks.length).toBeGreaterThan(0);
    });
    stop();
    const callCount = marks.length;
    queueTask(other, "build_resume", {}, now, now);
    await delay(QUIET_MILLISECONDS);
    other.close();

    expect(marks[0]).not.toBe(markBefore);
    expect(marks).toHaveLength(callCount);
  });

  test("leaves a signal file that exists as it is", () => {
    writeFileSync(signalFile, "1");

    const stop = watchChangeSignal(
      database,
      () => {},
      () => {},
    );
    stop();

    expect(readFileSync(signalFile, "utf8")).toBe("1");
  });

  test("says once that the file is lost, and watches no more", async () => {
    const onSignal = vi.fn();
    const onLost = vi.fn();
    const stop = await startWatching(onSignal, onLost);

    renameSync(signalFile, `${signalFile}-moved`);
    await vi.waitFor(() => {
      expect(onLost).toHaveBeenCalled();
    });
    writeFileSync(`${signalFile}-moved`, "1");
    await delay(QUIET_MILLISECONDS);
    stop();

    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onSignal).not.toHaveBeenCalled();
  });
});
