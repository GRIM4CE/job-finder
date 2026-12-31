import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { chooseHackerNewsClient } from "../choose-hacker-news-client.ts";
import { HITS } from "./hacker-news-answers.ts";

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
    path.join(folder, "hacker-news.json"),
    JSON.stringify({ threads: { hits: HITS }, items: {} }),
  );
  return folder;
}

describe("chooseHackerNewsClient", () => {
  test("builds the client that reads the folder when the board is fake", async () => {
    const client = chooseHackerNewsClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: fakeFolder(),
    });

    await expect(client.searchThreads()).resolves.toEqual(HITS);
  });

  test("builds a fake that asks no site when no folder is named", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await chooseHackerNewsClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: "",
    }).searchThreads();

    expect(fetch).not.toHaveBeenCalled();
  });

  test("builds the real client when the choice is unset", async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ hits: [] }))),
    );
    vi.stubGlobal("fetch", fetch);

    await chooseHackerNewsClient({}).searchThreads();

    expect(fetch).toHaveBeenCalledOnce();
  });
});
