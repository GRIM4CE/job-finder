import { afterEach, describe, expect, test, vi } from "vitest";
import { createRealHimalayasClient } from "../real-himalayas-client.ts";
import { jobLink } from "./himalayas-answers.ts";

const SHORT_TIMEOUT = 20;
const SERVER_ERROR = 503;

afterEach(() => {
  vi.unstubAllGlobals();
});

// No test reaches Himalayas: every answer is made here.
function answers(status: number, body = "") {
  const asked = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(body, { status })),
  );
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

describe("a search of the real Himalayas client", () => {
  test.each([
    [
      "a role",
      { query: "Frontend Engineer", country: "US", page: 1 },
      "q=Frontend+Engineer&country=US&sort=recent&ai_training=hide&page=1",
    ],
    [
      "a technology",
      { query: "C++ & React", country: "CA", page: 3 },
      "q=C%2B%2B+%26+React&country=CA&sort=recent&ai_training=hide&page=3",
    ],
    [
      "no home",
      { query: "React", country: undefined, page: 1 },
      "q=React&sort=recent&ai_training=hide&page=1",
    ],
  ])("asks its address for %s", async (_what, search, parameters) => {
    const asked = answers(200, '{"jobs":[{"guid":"one"}]}');

    await expect(
      createRealHimalayasClient().searchJobs(search),
    ).resolves.toEqual([{ guid: "one" }]);
    expect(asked()).toEqual([
      `https://himalayas.app/jobs/api/search?${parameters}`,
    ]);
  });

  test.each([
    ["another status", SERVER_ERROR, '{"jobs":[]}'],
    ["no list of jobs", 200, '{"jobs":"none"}'],
    ["no JSON", 200, "<p>Hello</p>"],
  ])("rejects an answer with %s", async (_what, status, body) => {
    answers(status, body);

    await expect(
      createRealHimalayasClient().searchJobs({
        query: "React",
        country: undefined,
        page: 1,
      }),
    ).rejects.toThrow(String(status));
  });

  test("rejects when no answer comes in time", async () => {
    neverAnswers();

    await expect(
      createRealHimalayasClient(SHORT_TIMEOUT).searchJobs({
        query: "React",
        country: undefined,
        page: 1,
      }),
    ).rejects.toThrow();
  });
});

describe("a job's page on the real Himalayas client", () => {
  test("is asked at the company and the job of the guid", async () => {
    const asked = answers(200);

    await createRealHimalayasClient().isJobClosed(jobLink("engineer"));

    expect(asked()).toEqual([
      "https://himalayas.app/jobs/api/companies/maple-learning/jobs/engineer",
    ]);
  });

  test.each([
    [404, true],
    [410, true],
    [200, false],
    [403, false],
    [SERVER_ERROR, false],
  ])("is closed for an answer of %i: %s", async (status, isClosed) => {
    answers(status);

    await expect(
      createRealHimalayasClient().isJobClosed(jobLink("engineer")),
    ).resolves.toBe(isClosed);
  });

  test("is not closed when no answer comes in time", async () => {
    neverAnswers();

    await expect(
      createRealHimalayasClient(SHORT_TIMEOUT).isJobClosed(jobLink("engineer")),
    ).resolves.toBe(false);
  });

  test("is not asked for a guid that names no job", async () => {
    const asked = answers(404);

    await expect(
      createRealHimalayasClient().isJobClosed("a-name"),
    ).resolves.toBe(false);
    expect(asked()).toEqual([]);
  });
});

describe("the pause of the real Himalayas client", () => {
  test("lasts one second", async () => {
    // The pause sleeps on Node's timers, which fake timers do not reach.
    const started = performance.now();

    await createRealHimalayasClient().pauseBetweenSearches();

    expect(performance.now() - started).toBeGreaterThanOrEqual(990);
  });
});
