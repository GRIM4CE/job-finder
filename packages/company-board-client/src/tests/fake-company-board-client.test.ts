import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { createFakeCompanyBoardClient } from "../fake-company-board-client.ts";
import { readCollection } from "../read-collection.ts";
import { LISTED } from "./board-answers.ts";

let folder: string | undefined;

afterEach(() => {
  if (folder !== undefined) {
    rmSync(folder, { recursive: true, force: true });
    folder = undefined;
  }
});

function fakeFolder(answer?: unknown): string {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-board-"));
  if (answer !== undefined) {
    writeFileSync(
      path.join(folder, "company-boards.json"),
      JSON.stringify(answer),
    );
  }
  return folder;
}

async function rowsOf(from: string | undefined): Promise<unknown[]> {
  const rows: unknown[] = [];
  const client = createFakeCompanyBoardClient(from);
  for await (const row of readCollection(client, new Date())) {
    rows.push(row);
  }
  return rows;
}

describe("the fake company boards", () => {
  test("give the file's rows as the collection does, and each url's job", async () => {
    const full = { title: "Frontend Engineer" };
    const from = fakeFolder({
      lastUpdated: new Date().toISOString(),
      rows: [{ company: "maplelearning" }],
      jobs: { [LISTED.url]: full, "https://example.com/gone": "gone" },
    });
    const client = createFakeCompanyBoardClient(from);

    await expect(rowsOf(from)).resolves.toEqual([{ company: "maplelearning" }]);
    await expect(client.readJob(LISTED)).resolves.toEqual(full);
    await expect(
      client.readJob({ ...LISTED, url: "https://example.com/gone" }),
    ).resolves.toBe("gone");
    await expect(
      client.readJob({ ...LISTED, url: "https://example.com/unlisted" }),
    ).resolves.toBe("gone");
  });

  test.each([
    ["no folder", () => undefined],
    ["no file", () => fakeFolder()],
  ])("list nothing with %s, and are up to date", async (_what, from) => {
    await expect(rowsOf(from())).resolves.toEqual([]);
  });

  test("reject a file with no rows or jobs", async () => {
    await expect(rowsOf(fakeFolder({ rows: [] }))).rejects.toThrow(
      "company-boards.json",
    );
  });
});
