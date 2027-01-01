import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, test, vi } from "vitest";
import { readCollection } from "../read-collection.ts";
import { createRealCompanyBoardClient } from "../real-company-board-client.ts";
import { ASHBY_ID, fixtureOf, LISTED } from "./board-answers.ts";

const SHORT_TIMEOUT = 20;
const COLLECTION =
  "https://raw.githubusercontent.com/Riley-Dorrington/job-board-data/HEAD/data/chunks";
const LEVER_URL = `https://jobs.lever.co/maplelearning/${ASHBY_ID}`;
const ASHBY_URL = `https://jobs.ashbyhq.com/maplelearning/${ASHBY_ID}`;
const WORKABLE_URL = "https://apply.workable.com/j/A1B2C3D4E5";

type Answer = {
  readonly status?: number;
  readonly body?: unknown;
  readonly location?: string;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

// No test reaches the collection or a board: every answer is made here.
function answers(...made: readonly Answer[]) {
  let next = 0;
  const asked = vi.fn<typeof fetch>(() => {
    const { status = 200, body = "", location } = made[next++] ?? {};
    return Promise.resolve(
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: location === undefined ? {} : { Location: location },
      }),
    );
  });
  vi.stubGlobal("fetch", asked);
  return () => asked.mock.calls.map(([address]) => address);
}

function neverAnswers() {
  vi.stubGlobal("fetch", (_address: string, { signal }: RequestInit) => {
    return new Promise((_resolve, reject) => {
      signal?.addEventListener("abort", () => {
        reject(new Error("timed out"));
      });
    });
  });
}

function readJob(url: string = LISTED.url) {
  return createRealCompanyBoardClient().readJob({ ...LISTED, url });
}

describe("the collection of the real client", () => {
  test("asks for the list of files and for a file of it", async () => {
    const asked = answers({ body: { chunks: [] } }, { body: "the bytes" });
    const client = createRealCompanyBoardClient();

    await expect(client.readManifest()).resolves.toEqual({ chunks: [] });
    const pieces: Uint8Array[] = [];
    for await (const piece of await client.readChunk("jobs_chunk_0.json.gz")) {
      pieces.push(piece);
    }

    expect(Buffer.concat(pieces).toString()).toBe("the bytes");
    expect(asked()).toEqual([
      `${COLLECTION}/jobs_manifest.json`,
      `${COLLECTION}/jobs_chunk_0.json.gz`,
    ]);
  });

  test("is unzipped and cut into rows from the answer's own body", async () => {
    const manifest = { last_updated: new Date().toISOString(), chunks: ["a"] };
    const answered = [
      Response.json(manifest),
      new Response(gzipSync('[{"company":"maplelearning"}]')),
    ];
    vi.stubGlobal("fetch", () => Promise.resolve(answered.shift()));

    const rows: unknown[] = [];
    const client = createRealCompanyBoardClient();
    for await (const row of readCollection(client, new Date())) {
      rows.push(row);
    }

    expect(rows).toEqual([{ company: "maplelearning" }]);
  });

  test("rejects another status for either", async () => {
    answers({ status: 503 }, { status: 404 });
    const client = createRealCompanyBoardClient();

    await expect(client.readManifest()).rejects.toThrow("503");
    await expect(client.readChunk("a")).rejects.toThrow("404");
  });
});

describe("a job of the real client", () => {
  test.each([
    [
      "Greenhouse",
      LISTED.url,
      fixtureOf("greenhouse-job"),
      "https://boards-api.greenhouse.io/v1/boards/maplelearning/jobs/7453081002?pay_transparency=true",
    ],
    [
      "Lever",
      LEVER_URL,
      fixtureOf("lever-job"),
      `https://api.lever.co/v0/postings/maplelearning/${ASHBY_ID}?mode=json`,
    ],
    [
      "Ashby",
      ASHBY_URL,
      fixtureOf("ashby-board"),
      "https://api.ashbyhq.com/posting-api/job-board/maplelearning?includeCompensation=true",
    ],
  ])("is read from %s", async (_board, url, body, address) => {
    const asked = answers({ body });

    await expect(readJob(url)).resolves.toMatchObject({
      title: "Senior Frontend Engineer",
    });
    expect(asked()).toEqual([address]);
  });

  test("is read from Workable after its link's redirect", async () => {
    const asked = answers(
      { status: 302, location: "/maplelearning/j/A1B2C3D4E5/" },
      { body: fixtureOf("workable-job") },
    );

    await expect(readJob(WORKABLE_URL)).resolves.toMatchObject({
      title: "Senior Frontend Engineer",
    });
    expect(asked()).toEqual([
      WORKABLE_URL,
      "https://apply.workable.com/api/v2/accounts/maplelearning/jobs/A1B2C3D4E5",
    ]);
  });

  test.each([400, 404, 410])("is gone on a %i", async (status) => {
    answers({ status });

    await expect(readJob()).resolves.toBe("gone");
  });

  test.each([
    ["the link redirects to /oops", [{ status: 302, location: "/oops" }]],
    ["the link answers 404", [{ status: 404 }]],
    [
      "the job answers 404 after the redirect",
      [{ status: 301, location: "/maple/j/A1B2C3D4E5" }, { status: 404 }],
    ],
  ])("is gone from Workable when %s", async (_what, made) => {
    answers(...made);

    await expect(readJob(WORKABLE_URL)).resolves.toBe("gone");
  });

  test("is gone for a link no board can be asked about, with no request", async () => {
    const asked = answers();

    await expect(readJob("https://example.com/jobs/1")).resolves.toBe("gone");
    expect(asked()).toEqual([]);
  });

  test.each([
    ["a 403", { status: 403 }],
    ["a 429", { status: 429 }],
    ["a 500", { status: 500 }],
    ["something that is not JSON", { body: "<html></html>" }],
    ["JSON that is no object", { body: "[]" }],
  ])("rejects on %s", async (_what, answer) => {
    answers(answer);

    await expect(readJob()).rejects.toThrow(
      "A company's board answered with status",
    );
  });

  test.each([
    ["no redirect", { status: 200 }],
    ["a redirect with no address", { status: 302 }],
    ["a redirect elsewhere", { status: 302, location: "/somewhere" }],
    ["a 429", { status: 429 }],
  ])("rejects when Workable's link gives %s", async (_what, answer) => {
    answers(answer);

    await expect(readJob(WORKABLE_URL)).rejects.toThrow();
  });

  test("rejects when no answer comes in time", async () => {
    neverAnswers();

    await expect(
      createRealCompanyBoardClient(SHORT_TIMEOUT).readJob(LISTED),
    ).rejects.toThrow("timed out");
  });

  test("gives a board 20 seconds", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    answers({ body: fixtureOf("greenhouse-job") });

    await readJob();

    expect(limit).toHaveBeenCalledExactlyOnceWith(20_000);
    limit.mockRestore();
  });
});
