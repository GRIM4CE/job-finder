import { afterEach, describe, expect, test, vi } from "vitest";
import { createRealHackerNewsClient } from "../real-hacker-news-client.ts";

const SHORT_TIMEOUT = 20;
const TOO_MANY_REQUESTS = 429;

afterEach(() => {
  vi.unstubAllGlobals();
});

// No test reaches Hacker News: every answer is made here.
function answers(status: number, body: string) {
  const asked = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(body, { status })),
  );
  vi.stubGlobal("fetch", asked);
  return () => asked.mock.calls.map(([address]) => address);
}

describe("the real Hacker News client", () => {
  test("asks the search for the account's threads and gives its hits", async () => {
    const asked = answers(200, '{"hits":[{"objectID":"5000"}]}');

    await expect(createRealHackerNewsClient().searchThreads()).resolves.toEqual(
      [{ objectID: "5000" }],
    );
    expect(asked()).toEqual([
      "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring",
    ]);
  });

  test("asks for one thread and gives its top-level posts", async () => {
    const asked = answers(200, '{"children":[{"id":1}]}');

    await expect(
      createRealHackerNewsClient().readPosts("5000"),
    ).resolves.toEqual([{ id: 1 }]);
    expect(asked()).toEqual(["https://hn.algolia.com/api/v1/items/5000"]);
  });

  test.each([
    ["another status", TOO_MANY_REQUESTS, '{"hits":[],"children":[]}'],
    ["no list", 200, '{"hits":"none","children":"none"}'],
    ["no JSON", 200, "<p>Hello</p>"],
  ])("rejects an answer with %s", async (_what, status, body) => {
    answers(status, body);
    const client = createRealHackerNewsClient();

    await expect(client.searchThreads()).rejects.toThrow(String(status));
    await expect(client.readPosts("5000")).rejects.toThrow(String(status));
  });

  test("waits 20 seconds for an answer", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    answers(200, '{"hits":[]}');

    await createRealHackerNewsClient().searchThreads();

    expect(timeout).toHaveBeenCalledExactlyOnceWith(20_000);
    timeout.mockRestore();
  });

  test("rejects when no answer comes in time", async () => {
    vi.stubGlobal("fetch", (_address: string, { signal }: RequestInit) => {
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new Error("timed out"));
        });
      });
    });

    await expect(
      createRealHackerNewsClient(SHORT_TIMEOUT).searchThreads(),
    ).rejects.toThrow("timed out");
  });
});
