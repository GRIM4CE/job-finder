import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { chooseHimalayasClient } from "../choose-himalayas-client.ts";

const SEARCH = { query: "Frontend", country: undefined, page: 1 };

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
    path.join(folder, "himalayas.json"),
    JSON.stringify({ jobs: ["a job"] }),
  );
  return folder;
}

describe("chooseHimalayasClient", () => {
  test("builds the client that reads the folder when the board is fake", async () => {
    const client = chooseHimalayasClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: fakeFolder(),
    });

    await expect(client.searchJobs(SEARCH)).resolves.toEqual(["a job"]);
  });

  test("builds a fake with no jobs when no folder is named", async () => {
    const client = chooseHimalayasClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: "",
    });

    await expect(client.searchJobs(SEARCH)).resolves.toEqual([]);
  });

  test("builds the real client when the choice is unset", async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ jobs: [] }))),
    );
    vi.stubGlobal("fetch", fetch);

    await chooseHimalayasClient({}).searchJobs(SEARCH);

    expect(fetch).toHaveBeenCalledOnce();
  });

  test("throws for another value, naming the variable", () => {
    expect(() => chooseHimalayasClient({ JOB_BOARD_CLIENT: "x" })).toThrow(
      /JOB_BOARD_CLIENT/,
    );
  });
});
