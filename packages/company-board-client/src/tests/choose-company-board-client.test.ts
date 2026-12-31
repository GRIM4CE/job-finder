import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { chooseCompanyBoardClient } from "../choose-company-board-client.ts";

let folder: string | undefined;

afterEach(() => {
  vi.unstubAllGlobals();
  if (folder !== undefined) {
    rmSync(folder, { recursive: true, force: true });
    folder = undefined;
  }
});

function fakeFolder(): string {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-board-"));
  writeFileSync(
    path.join(folder, "company-boards.json"),
    JSON.stringify({ lastUpdated: "a time", rows: [], jobs: {} }),
  );
  return folder;
}

describe("chooseCompanyBoardClient", () => {
  test("builds the client that reads the folder when the board is fake", async () => {
    const client = chooseCompanyBoardClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: fakeFolder(),
    });

    await expect(client.readManifest()).resolves.toMatchObject({
      last_updated: "a time",
    });
  });

  test("builds a fake with no folder when none is named", async () => {
    const client = chooseCompanyBoardClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: "",
    });

    await expect(
      client.readJob({
        url: "https://example.com/1",
        title: "Frontend Engineer",
        company: "maplelearning",
        locationText: undefined,
      }),
    ).resolves.toBe("gone");
  });

  test("builds the real client when the choice is unset", async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response("{}")));
    vi.stubGlobal("fetch", fetch);

    await chooseCompanyBoardClient({}).readManifest();

    expect(fetch).toHaveBeenCalledOnce();
  });

  test("throws for another value, naming the variable", () => {
    expect(() => chooseCompanyBoardClient({ JOB_BOARD_CLIENT: "x" })).toThrow(
      /JOB_BOARD_CLIENT/,
    );
  });
});
