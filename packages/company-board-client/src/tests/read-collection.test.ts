import { gzipSync } from "node:zlib";
import { daysBefore } from "@job-finder/utilities/moments";
import { describe, expect, test } from "vitest";
import type { CompanyBoardClient } from "../company-board-client.ts";
import { findCompanyBoardJobs, readCollection } from "../read-collection.ts";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const MANIFEST = { last_updated: NOW.toISOString(), chunks: ["a", "b"] };

function row(name: string, overrides: Record<string, unknown> = {}) {
  return {
    company: name,
    title: "Frontend Engineer",
    location: "Remote",
    url: `https://boards.greenhouse.io/${name}/jobs/1`,
    ats: "Greenhouse",
    is_recruiter: false,
    first_seen: "2026-12-10T08:00:00.000000Z",
    ...overrides,
  };
}

// A gzip file with its text stored as it is, so that a cut of its bytes is a
// cut of the text.
function stored(rows: readonly unknown[]): Buffer {
  return gzipSync(JSON.stringify(rows), { level: 0 });
}

function clientOf(
  readChunk: CompanyBoardClient["readChunk"],
  manifest: unknown = MANIFEST,
): CompanyBoardClient {
  return {
    readManifest: () => Promise.resolve(manifest),
    readChunk,
    readJob: () => Promise.reject(new Error("No job is read here.")),
  };
}

async function* whole(bytes: Uint8Array) {
  yield await Promise.resolve(bytes);
}

async function rowsOf(client: CompanyBoardClient): Promise<unknown[]> {
  const rows: unknown[] = [];
  for await (const read of readCollection(client, NOW)) {
    rows.push(read);
  }
  return rows;
}

describe("the files of the collection", () => {
  test("give a row before their stream has ended, and are asked for one at a time", async () => {
    const events: string[] = [];
    const first = stored([row("one"), row("two")]);
    const half = Math.floor(first.length / 2) + 20;
    let release: (() => void) | undefined;
    const isReleased = new Promise<void>((resolve) => {
      release = resolve;
    });
    async function* firstChunk() {
      yield first.subarray(0, half);
      // The rest waits for the first row to have come out.
      await isReleased;
      yield first.subarray(half);
      events.push("a ended");
    }
    const client = clientOf((fileName) => {
      events.push(`${fileName} asked`);
      return Promise.resolve(
        fileName === "a" ? firstChunk() : whole(stored([row("three")])),
      );
    });

    for await (const read of readCollection(client, NOW)) {
      events.push(`row ${(read as { company: string }).company}`);
      release?.();
    }

    expect(events).toEqual([
      "a asked",
      "row one",
      "a ended",
      "row two",
      "b asked",
      "row three",
    ]);
  });

  test.each([
    ["is not gzipped", Buffer.from("[]")],
    ["is cut short", gzipSync("[{}]").subarray(0, 8)],
    ["holds no list", gzipSync('{"rows":[]}')],
  ])("fail the read when one %s", async (_what, bytes) => {
    const client = clientOf((fileName) =>
      Promise.resolve(whole(fileName === "a" ? stored([row("one")]) : bytes)),
    );

    await expect(rowsOf(client)).rejects.toThrow();
  });

  test("fail the read when a stream breaks off", async () => {
    async function* broken() {
      yield await Promise.resolve(stored([row("one")]).subarray(0, 30));
      throw new Error("The connection was lost.");
    }

    await expect(
      rowsOf(clientOf(() => Promise.resolve(broken()))),
    ).rejects.toThrow("The connection was lost.");
  });

  test.each([
    ["no list of files", { last_updated: NOW.toISOString() }],
    ["no time", { chunks: [] }],
    ["a time that cannot be read", { last_updated: "soon", chunks: [] }],
    ["no object", undefined],
  ])("are not asked for with %s", async (_what, manifest) => {
    const client = clientOf(() => Promise.reject(new Error("Asked.")));

    await expect(
      rowsOf({ ...client, readManifest: () => Promise.resolve(manifest) }),
    ).rejects.toThrow("has no list of files");
  });

  test("are not asked for when the collection was made over 3 days ago", async () => {
    const lastUpdated = new Date(daysBefore(NOW, 3).getTime() - 1);
    const client = clientOf(() => Promise.reject(new Error("Asked.")), {
      last_updated: lastUpdated.toISOString(),
      chunks: ["a"],
    });

    await expect(rowsOf(client)).rejects.toThrow(
      "The collection of company boards is out of date.",
    );
  });

  test("are read when the collection was made 3 days ago to the moment", async () => {
    const client = clientOf(
      () => Promise.resolve(whole(stored([row("one")]))),
      {
        last_updated: daysBefore(NOW, 3).toISOString(),
        chunks: ["a"],
      },
    );

    await expect(rowsOf(client)).resolves.toHaveLength(1);
  });

  test("give the kept rows of them all, those first seen last first", async () => {
    const files: Record<string, unknown[]> = {
      a: [
        row("older", { first_seen: "2026-12-08T08:00:00.000000Z" }),
        row("newest", { first_seen: "2026-12-10T11:00:00.000000Z" }),
        row("unwanted", { title: "Sales Manager" }),
      ],
      b: [row("middle", { first_seen: "2026-12-09T08:00:00.000000Z" })],
    };
    const client = clientOf((fileName) =>
      Promise.resolve(whole(gzipSync(JSON.stringify(files[fileName])))),
    );

    const jobs = await findCompanyBoardJobs(client, {
      now: NOW,
      country: undefined,
    });

    expect(jobs.map((job) => job.company)).toEqual([
      "newest",
      "middle",
      "older",
    ]);
  });
});
