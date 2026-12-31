import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
  runInTransaction,
} from "../database-connection.ts";

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-database-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function pragma(database: Database, name: string): unknown {
  const row = database.prepare(`PRAGMA ${name}`).get() ?? {};
  return Object.values(row)[0];
}

function countThings(database: Database): number {
  const row = database.prepare("SELECT count(*) AS total FROM thing").get() as {
    total: number;
  };
  return row.total;
}

describe("openDatabase", () => {
  test("creates the folder and the file when they are missing", () => {
    const databasePath = path.join(folder, "nested", "job-finder.sqlite");
    const database = openDatabase(databasePath);
    database.close();
    expect(existsSync(databasePath)).toBe(true);
  });

  test("turns on WAL, foreign keys and a 5000 ms busy timeout", () => {
    const database = openDatabase(path.join(folder, "job-finder.sqlite"));
    expect(pragma(database, "journal_mode")).toBe("wal");
    expect(pragma(database, "foreign_keys")).toBe(1);
    expect(pragma(database, "busy_timeout")).toBe(5000);
    database.close();
  });
});

describe("runInTransaction", () => {
  test("keeps nothing from work that throws", () => {
    const database = openDatabase(IN_MEMORY_DATABASE);
    database.exec("CREATE TABLE thing (id INTEGER)");
    expect(() =>
      runInTransaction(database, () => {
        database.exec("INSERT INTO thing VALUES (1)");
        throw new Error("stop");
      }),
    ).toThrow("stop");
    expect(
      database.prepare("SELECT count(*) AS total FROM thing").get(),
    ).toEqual({ total: 0 });
    database.close();
  });

  test("commits the work's changes and returns its result", () => {
    const database = openDatabase(IN_MEMORY_DATABASE);
    database.exec("CREATE TABLE thing (id INTEGER)");

    const result = runInTransaction(database, () => {
      database.exec("INSERT INTO thing VALUES (1)");
      return "done";
    });

    expect(result).toBe("done");
    expect(database.isTransaction).toBe(false);
    expect(countThings(database)).toBe(1);
    database.close();
  });

  test("joins an open transaction, so an outer failure undoes the inner work", () => {
    const database = openDatabase(IN_MEMORY_DATABASE);
    database.exec("CREATE TABLE thing (id INTEGER)");

    expect(() =>
      runInTransaction(database, () => {
        const inner = runInTransaction(database, () => {
          database.exec("INSERT INTO thing VALUES (1)");
          return "inner";
        });
        expect(inner).toBe("inner");
        expect(database.isTransaction).toBe(true);
        throw new Error("outer stop");
      }),
    ).toThrow("outer stop");

    expect(countThings(database)).toBe(0);
    database.close();
  });

  test("keeps the inner work when the outer transaction commits", () => {
    const database = openDatabase(IN_MEMORY_DATABASE);
    database.exec("CREATE TABLE thing (id INTEGER)");

    runInTransaction(database, () => {
      runInTransaction(database, () =>
        database.exec("INSERT INTO thing VALUES (1)"),
      );
    });

    expect(countThings(database)).toBe(1);
    database.close();
  });

  test("rolls back and throws when the work returns a promise, even a rejected one", async () => {
    const database = openDatabase(IN_MEMORY_DATABASE);
    database.exec("CREATE TABLE thing (id INTEGER)");

    expect(() =>
      runInTransaction(database, async () => {
        database.exec("INSERT INTO thing VALUES (1)");
        await Promise.resolve();
        throw new Error("late failure");
      }),
    ).toThrow("does not return a promise");

    await Promise.resolve();
    expect(database.isTransaction).toBe(false);
    expect(countThings(database)).toBe(0);
    database.close();
  });

  test("throws the work's error when the work ended the transaction itself", () => {
    const database = openDatabase(IN_MEMORY_DATABASE);

    expect(() =>
      runInTransaction(database, () => {
        database.exec("ROLLBACK");
        throw new Error("original");
      }),
    ).toThrow("original");
    database.close();
  });
});
