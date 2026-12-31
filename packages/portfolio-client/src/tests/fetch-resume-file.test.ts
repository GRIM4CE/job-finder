import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchResumeFile } from "../fetch-resume-file.ts";

const ADDRESS = "https://example.com/resume.json";
const TWENTY_SECONDS = 20_000;
const NOT_FOUND = 404;
const UNREACHABLE = { isFetched: false, failure: "unreachable" };
const FIXTURE = fileURLToPath(
  new URL("../../fixtures/first-published-resume.json", import.meta.url),
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function hostAnswers(status: number, body: string) {
  const calls: [string, RequestInit][] = [];
  vi.stubGlobal("fetch", (address: string, init: RequestInit) => {
    calls.push([address, init]);
    return Promise.resolve(new Response(body, { status }));
  });
  return calls;
}

describe("fetchResumeFile with the real client", () => {
  it("asks for a fresh copy and gives up after 20 seconds", async () => {
    const calls = hostAnswers(200, "{}");
    const timeout = vi.spyOn(AbortSignal, "timeout");

    await expect(fetchResumeFile(ADDRESS, {})).resolves.toEqual({
      isFetched: true,
      body: "{}",
    });

    expect(calls).toHaveLength(1);
    const [address, init] = calls[0];
    expect(address).toBe(ADDRESS);
    expect(init.method).toBe("GET");
    expect(init.cache).toBe("no-store");
    expect(init.headers).toEqual({});
    expect(init.redirect).toBeUndefined();
    expect(timeout).toHaveBeenCalledWith(TWENTY_SECONDS);
    expect(init.signal).toBe(timeout.mock.results[0]?.value);
  });

  it("is used for any other value of PORTFOLIO_CLIENT", async () => {
    const calls = hostAnswers(200, "{}");

    await fetchResumeFile(ADDRESS, { PORTFOLIO_CLIENT: "something" });

    expect(calls).toHaveLength(1);
  });

  it("answers unreachable for a 404", async () => {
    hostAnswers(NOT_FOUND, "gone");

    await expect(fetchResumeFile(ADDRESS, {})).resolves.toEqual(UNREACHABLE);
  });

  it("answers unreachable for a network error", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));

    await expect(fetchResumeFile(ADDRESS, {})).resolves.toEqual(UNREACHABLE);
  });

  it("answers unreachable for a timeout", async () => {
    const timedOut = new DOMException("Too slow", "TimeoutError");
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(
      AbortSignal.abort(timedOut),
    );
    vi.stubGlobal("fetch", (_address: string, init: RequestInit) =>
      init.signal?.aborted
        ? Promise.reject(timedOut)
        : Promise.resolve(new Response("{}")),
    );

    await expect(fetchResumeFile(ADDRESS, {})).resolves.toEqual(UNREACHABLE);
  });
});

describe("fetchResumeFile with the fake client", () => {
  it("serves the fake file, whatever the address, without the network", async () => {
    const calls = hostAnswers(200, "from the network");

    await expect(
      fetchResumeFile(ADDRESS, {
        PORTFOLIO_CLIENT: "fake",
        PORTFOLIO_FAKE_FILE_PATH: FIXTURE,
      }),
    ).resolves.toEqual({
      isFetched: true,
      body: readFileSync(FIXTURE, "utf8"),
    });
    expect(calls).toEqual([]);
  });

  it.each([
    ["a missing file", `${FIXTURE}.missing`],
    ["no path", undefined],
  ])("answers unreachable for %s", async (_name, filePath) => {
    await expect(
      fetchResumeFile(ADDRESS, {
        PORTFOLIO_CLIENT: "fake",
        PORTFOLIO_FAKE_FILE_PATH: filePath,
      }),
    ).resolves.toEqual(UNREACHABLE);
  });
});
