import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { chooseHimalayasClient } from "../choose-himalayas-client.ts";
import { createFakeHimalayasClient } from "../fake-himalayas-client.ts";
import { answeredJob, jobLink } from "./himalayas-answers.ts";

const JOBS = [answeredJob("engineer")];
const SEARCH = { query: "React", country: undefined, page: 1 };

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "job-finder-boards-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function publish(answer: unknown): void {
  writeFileSync(path.join(folder, "himalayas.json"), JSON.stringify(answer));
}

describe("the fake Himalayas client", () => {
  test("gives the file's jobs on page 1 of every search and none after it", async () => {
    publish({ jobs: JOBS });
    const client = createFakeHimalayasClient(folder);

    await expect(client.searchJobs(SEARCH)).resolves.toEqual(JOBS);
    await expect(
      client.searchJobs({ ...SEARCH, query: "Vue" }),
    ).resolves.toEqual(JOBS);
    await expect(client.searchJobs({ ...SEARCH, page: 2 })).resolves.toEqual(
      [],
    );
  });

  test("asks no site, so it never pauses", async () => {
    const started = performance.now();

    await createFakeHimalayasClient(folder).pauseBetweenSearches();

    expect(performance.now() - started).toBeLessThan(500);
  });

  test("says which guids are closed", async () => {
    publish({ jobs: JOBS, closed: [jobLink("engineer")] });
    const client = createFakeHimalayasClient(folder);

    await expect(client.isJobClosed(jobLink("engineer"))).resolves.toBe(true);
    await expect(client.isJobClosed(jobLink("other"))).resolves.toBe(false);
  });

  test.each([
    ["no folder", () => createFakeHimalayasClient(undefined)],
    ["no file in the folder", () => createFakeHimalayasClient(folder)],
  ])("lists no jobs with %s", async (_what, create) => {
    await expect(create().searchJobs(SEARCH)).resolves.toEqual([]);
  });

  test("rejects a file that holds no list of jobs", async () => {
    publish({});

    await expect(
      createFakeHimalayasClient(folder).searchJobs(SEARCH),
    ).rejects.toThrow(/list of jobs/);
  });
});

describe("chooseHimalayasClient", () => {
  test("builds the fake client for fake, which reads JOB_BOARD_FAKE_PATH", async () => {
    publish({ jobs: JOBS });

    const client = chooseHimalayasClient({
      JOB_BOARD_CLIENT: "fake",
      JOB_BOARD_FAKE_PATH: folder,
    });

    await expect(client.searchJobs(SEARCH)).resolves.toEqual(JOBS);
  });

  test("builds a client for real or unset, and throws for another value", () => {
    expect(chooseHimalayasClient({})).toHaveProperty("searchJobs");
    expect(chooseHimalayasClient({ JOB_BOARD_CLIENT: "real" })).toHaveProperty(
      "isJobClosed",
    );
    expect(() => chooseHimalayasClient({ JOB_BOARD_CLIENT: "x" })).toThrow(
      /JOB_BOARD_CLIENT/,
    );
  });
});
