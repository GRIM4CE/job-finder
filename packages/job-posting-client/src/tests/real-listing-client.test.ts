import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createRealListingClient } from "../real-listing-client.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const ADDRESS = "https://builtin.com/job/a/1";
const SHORT_TIMEOUT = 20;
const SERVER_ERROR = 503;
// No test looks a host up for real.
const PUBLIC_HOST = () => Promise.resolve(["8.8.8.8"]);

function realClient(timeoutMilliseconds?: number) {
  return createRealListingClient(timeoutMilliseconds, PUBLIC_HOST);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function siteAnswers(status: number, body = "", retryAfter?: string) {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      new Response(status === 204 ? null : body, {
        status,
        headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter },
      }),
    ),
  );
}

describe("the real listing client", () => {
  test("turns a 200 into the page", async () => {
    siteAnswers(200, "<p>Hi</p>");

    await expect(realClient().fetchListing(ADDRESS, NOW)).resolves.toEqual({
      kind: "page",
      html: "<p>Hi</p>",
    });
  });

  test.each([404, 410])("turns a %i into gone", async (status) => {
    siteAnswers(status);

    await expect(realClient().fetchListing(ADDRESS, NOW)).resolves.toEqual({
      kind: "gone",
    });
  });

  test.each([429, SERVER_ERROR, 500, 403, 301, 204])(
    "turns a %i into a refusal that names the status",
    async (status) => {
      siteAnswers(status);

      const result = await realClient().fetchListing(ADDRESS, NOW);

      expect(result).toMatchObject({
        kind: "refused",
        retryAfter: undefined,
      });
      expect(result).toHaveProperty("reason");
      expect((result as { reason: string }).reason).toContain(String(status));
    },
  );

  test("gives a refusal its status and the byte length of its body", async () => {
    // 9 characters, 12 bytes in UTF-8.
    siteAnswers(429, "<p>é€</p>");

    await expect(
      realClient().fetchListing(ADDRESS, NOW),
    ).resolves.toMatchObject({ kind: "refused", status: 429, answerBytes: 12 });
  });

  test("asks for the address it is given", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", (address: string) => {
      asked.push(address);
      return Promise.resolve(new Response(""));
    });

    await realClient().fetchListing(ADDRESS);

    expect(asked).toEqual([ADDRESS]);
  });

  test("turns a network error into a refusal", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));

    await expect(realClient().fetchListing(ADDRESS, NOW)).resolves.toEqual({
      kind: "refused",
      reason: "fetch failed",
      retryAfter: undefined,
      status: undefined,
      answerBytes: undefined,
    });
  });

  test("turns a site that does not answer in time into a refusal", async () => {
    vi.stubGlobal(
      "fetch",
      (_address: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            reject(signal.reason as Error);
          });
        }),
    );

    await expect(
      realClient(SHORT_TIMEOUT).fetchListing(ADDRESS, NOW),
    ).resolves.toMatchObject({ kind: "refused", retryAfter: undefined });
  });

  test("reads retryAfter from a header in seconds, counted from now", async () => {
    siteAnswers(429, "", "120");

    const result = await realClient().fetchListing(ADDRESS, NOW);

    expect(result).toMatchObject({
      retryAfter: new Date("2026-12-11T12:02:00.000Z"),
    });
  });

  test("reads retryAfter from a header that is an HTTP date", async () => {
    siteAnswers(SERVER_ERROR, "", "Fri, 11 Dec 2026 15:30:00 GMT");

    const result = await realClient().fetchListing(ADDRESS, NOW);

    expect(result).toMatchObject({
      retryAfter: new Date("2026-12-11T15:30:00.000Z"),
    });
  });

  test("leaves retryAfter undefined for a header that cannot be read, or an empty one", async () => {
    for (const retryAfter of ["soon", "", "-5", "1.5"]) {
      siteAnswers(429, "", retryAfter);

      const result = await realClient().fetchListing(ADDRESS, NOW);

      expect(result).toMatchObject({ retryAfter: undefined });
    }
  });

  test("takes the time from the clock when it is not given one", async () => {
    siteAnswers(429, "", "60");
    const before = Date.now();

    const result = await realClient().fetchListing(ADDRESS);

    expect(result.kind).toBe("refused");
    const retryAfter = (result as { retryAfter: Date }).retryAfter.getTime();
    expect(retryAfter).toBeGreaterThanOrEqual(before + 60_000);
  });
});

describe("the real listing client over a redirect", () => {
  test("follows a 301 to the longer address and gives the page it ends on", async () => {
    const server = createServer((request, response) => {
      if (request.url === "/jobs/view/1/") {
        response.writeHead(301, { Location: "/jobs/view/a-job-1/" });
        response.end();
        return;
      }
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end("<p>The page</p>");
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as AddressInfo;
    // The client refuses http and this machine's own address, so the server
    // here stands in for a public site, and fetch itself does the rest.
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (address: string, init: RequestInit) =>
      realFetch(
        `http://127.0.0.1:${String(port)}${new URL(address).pathname}`,
        init,
      ),
    );

    try {
      const result = await realClient().fetchListing(
        "https://jobs.example.com/jobs/view/1/",
      );

      expect(result).toEqual({ kind: "page", html: "<p>The page</p>" });
    } finally {
      server.close();
    }
  });
});

describe("the real listing client's limits", () => {
  test.each([
    ["an address that is not https", "http://builtin.com/job/a/1"],
    ["a private address", "https://192.168.0.1/job/a/1"],
  ])("refuses %s with fixed words", async (_name, address) => {
    siteAnswers(200, "<p>Hi</p>");

    await expect(realClient().fetchListing(address, NOW)).resolves.toEqual({
      kind: "refused",
      reason: "The address is not one the app may fetch.",
      retryAfter: undefined,
      status: undefined,
      answerBytes: undefined,
    });
  });

  test("refuses a page over 5 MB with fixed words", async () => {
    siteAnswers(200, "a".repeat(5 * 1024 * 1024 + 1));

    await expect(realClient().fetchListing(ADDRESS, NOW)).resolves.toEqual({
      kind: "refused",
      reason: "The page is larger than 5 MB.",
      retryAfter: undefined,
      status: undefined,
      answerBytes: undefined,
    });
  });
});
