import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveBankSource } from "@job-finder/database/bank-source-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { pullResumeBank } from "../pull-resume-bank.ts";

const NOW = new Date("2026-12-21T10:00:00.000Z");
const LATER = new Date("2026-12-22T11:00:00.000Z");
const FIXTURE_FOLDER = path.join(import.meta.dirname, "..", "..", "fixtures");
const FIRST = path.join(FIXTURE_FOLDER, "first-published-resume.json");
const REPUBLISHED = path.join(FIXTURE_FOLDER, "republished-resume.json");
const UNKNOWN_MAJOR = path.join(
  FIXTURE_FOLDER,
  "unknown-major-version-resume.json",
);

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-pull-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function fake(filePath: string) {
  return { PORTFOLIO_CLIENT: "fake", PORTFOLIO_FAKE_FILE_PATH: filePath };
}

function databaseWithAddress(): Database {
  const database = openTestDatabase();
  saveBankSource(
    database,
    "https://example.com/resume.json",
    NOW.toISOString(),
  );
  return database;
}

function rows(database: Database): unknown[] {
  return database.prepare("SELECT * FROM bank_version ORDER BY id").all();
}

describe("pullResumeBank", () => {
  it("answers no_address and adds nothing before an address is saved", async () => {
    const database = openTestDatabase();

    await expect(pullResumeBank(database, fake(FIRST), NOW)).resolves.toEqual({
      kind: "no_address",
    });
    expect(rows(database)).toEqual([]);
  });

  it("adds a row for the first file, with its version and the time", async () => {
    const database = databaseWithAddress();
    const body = readFileSync(FIRST, "utf8");

    await expect(pullResumeBank(database, fake(FIRST), NOW)).resolves.toEqual({
      kind: "added",
      version: "1.0.0",
    });
    expect(rows(database)).toMatchObject([
      {
        file_version: "1.0.0",
        file_modified_at: "2026-11-02",
        pulled_at: NOW.toISOString(),
        body,
      },
    ]);
  });

  it("answers same for the same file, and changes no row", async () => {
    const database = databaseWithAddress();
    await pullResumeBank(database, fake(FIRST), NOW);
    const before = rows(database);

    await expect(pullResumeBank(database, fake(FIRST), LATER)).resolves.toEqual(
      { kind: "same", savedVersion: "1.0.0" },
    );
    expect(rows(database)).toEqual(before);

    await expect(
      pullResumeBank(database, fake(REPUBLISHED), NOW),
    ).resolves.toEqual({
      kind: "added",
      version: "1.1.0",
      previousVersion: "1.0.0",
    });
    expect(rows(database)).toHaveLength(2);
  });

  it("answers older for a lower version, and changes no row", async () => {
    const database = databaseWithAddress();
    await pullResumeBank(database, fake(FIRST), NOW);
    await pullResumeBank(database, fake(REPUBLISHED), NOW);
    const before = rows(database);
    expect(before).toHaveLength(2);

    await expect(pullResumeBank(database, fake(FIRST), LATER)).resolves.toEqual(
      {
        kind: "older",
        version: "1.0.0",
        savedVersion: "1.1.0",
      },
    );
    expect(rows(database)).toEqual(before);
  });

  it("keeps the one saved row when a later pull fails", async () => {
    const database = databaseWithAddress();
    await pullResumeBank(database, fake(REPUBLISHED), NOW);
    const before = rows(database);
    expect(before).toMatchObject([{ file_version: "1.1.0" }]);
    const shapeless = path.join(folder, "shapeless.json");
    writeFileSync(shapeless, "{}");
    const markup = path.join(folder, "markup.json");
    writeFileSync(markup, "<!doctype html>");

    for (const [filePath, failure] of [
      [path.join(folder, "absent.json"), "unreachable"],
      [markup, "not_json"],
      [shapeless, "wrong_shape"],
      [UNKNOWN_MAJOR, "unknown_major_version"],
    ]) {
      await expect(
        pullResumeBank(database, fake(filePath), LATER),
      ).resolves.toEqual({ kind: "failed", failure });
      expect(rows(database)).toEqual(before);
    }
  });

  it("answers failed and adds nothing for a missing or refused file", async () => {
    const database = databaseWithAddress();
    const refused = path.join(folder, "refused.json");
    writeFileSync(refused, "{}");
    const page = path.join(folder, "page.json");
    writeFileSync(page, "<!doctype html>");

    await expect(
      pullResumeBank(database, fake(path.join(folder, "none.json")), NOW),
    ).resolves.toEqual({ kind: "failed", failure: "unreachable" });
    await expect(pullResumeBank(database, fake(refused), NOW)).resolves.toEqual(
      { kind: "failed", failure: "wrong_shape" },
    );
    await expect(pullResumeBank(database, fake(page), NOW)).resolves.toEqual({
      kind: "failed",
      failure: "not_json",
    });
    await expect(
      pullResumeBank(database, fake(UNKNOWN_MAJOR), NOW),
    ).resolves.toEqual({ kind: "failed", failure: "unknown_major_version" });
    expect(rows(database)).toEqual([]);
  });

  it("fetches the file at the saved address", async () => {
    const database = databaseWithAddress();
    const asked: string[] = [];
    vi.stubGlobal("fetch", (address: string) => {
      asked.push(address);
      return Promise.resolve(new Response(readFileSync(FIRST, "utf8")));
    });

    await expect(pullResumeBank(database, {}, NOW)).resolves.toEqual({
      kind: "added",
      version: "1.0.0",
    });
    expect(asked).toEqual(["https://example.com/resume.json"]);
  });
});

function saveProfileWithPicks(database: Database): void {
  insertProfileVersion(database, {
    body: "Ten years of web products.",
    minimumSalaryCents: undefined,
    picks: {
      rolesWanted: ["Frontend"],
      rolesRuledOut: [],
      industriesPreferred: [],
      industriesRuledOut: [],
      technologiesWanted: [],
      technologiesRuledOut: [],
    },
    createdAt: NOW.toISOString(),
  });
}

function suggestionTasks(database: Database): unknown[] {
  return database
    .prepare("SELECT status FROM task WHERE kind = 'suggest_roles'")
    .all();
}

describe("pullResumeBank and suggested roles", () => {
  it("queues one task when it adds a copy, and none when it adds none", async () => {
    const database = databaseWithAddress();
    saveProfileWithPicks(database);

    await pullResumeBank(database, fake(FIRST), NOW);
    expect(suggestionTasks(database)).toHaveLength(1);

    database.exec("DELETE FROM task");
    await pullResumeBank(database, fake(FIRST), LATER);
    expect(suggestionTasks(database)).toEqual([]);
  });

  it("queues none while no profile version has picks", async () => {
    const database = databaseWithAddress();

    await pullResumeBank(database, fake(FIRST), NOW);

    expect(suggestionTasks(database)).toEqual([]);
  });
});
