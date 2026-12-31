import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import { get, getStream, post } from "../send-request.ts";

const ADDRESS = "https://example.test/a";
const LONG_TIMEOUT = 5000;
const SHORT_TIMEOUT = 50;
const NOT_FOUND = 404;

let server: Server | undefined;

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
  vi.unstubAllGlobals();
});

async function listen(handler: Parameters<typeof createServer>[1]) {
  server = createServer(handler);
  const started = server;
  await new Promise<void>((resolve) => started.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${String((started.address() as AddressInfo).port)}/`;
}

describe("get and post", () => {
  test("returns the status, success, headers and body of a 200 response", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response("hello", { headers: { "Retry-After": "30" } }),
      ),
    );

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response.status).toBe(200);
    expect(response.isSuccess).toBe(true);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(response.body).toBe("hello");
  });

  test("returns a 404 response as a response that is not a success", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response("gone", {
          status: NOT_FOUND,
          headers: { "X-Reason": "missing" },
        }),
      ),
    );

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response).toMatchObject({
      status: NOT_FOUND,
      isSuccess: false,
      body: "gone",
    });
    expect(response.headers.get("X-Reason")).toBe("missing");
  });

  test("get sends a GET with a time limit and no Authorization without a token", async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", (address: string, init: RequestInit) => {
      calls.push([address, init]);
      return Promise.resolve(new Response(""));
    });

    await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(calls).toHaveLength(1);
    const [address, init] = calls[0];
    expect(address).toBe(ADDRESS);
    expect(init.method).toBe("GET");
    expect(init.headers).toEqual({});
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  test("get adds the bearer token as an Authorization header", async () => {
    const calls: RequestInit[] = [];
    vi.stubGlobal("fetch", (_address: string, init: RequestInit) => {
      calls.push(init);
      return Promise.resolve(new Response(""));
    });

    await get(ADDRESS, {
      timeoutMilliseconds: LONG_TIMEOUT,
      bearerToken: "secret",
    });

    expect(calls[0].headers).toEqual({ Authorization: "Bearer secret" });
  });

  test("get sends the headers option as given, beside the bearer token", async () => {
    const calls: RequestInit[] = [];
    vi.stubGlobal("fetch", (_address: string, init: RequestInit) => {
      calls.push(init);
      return Promise.resolve(new Response(""));
    });

    await get(ADDRESS, {
      timeoutMilliseconds: LONG_TIMEOUT,
      bearerToken: "secret",
      headers: { "X-Test": "yes" },
    });

    expect(calls[0].headers).toEqual({
      "X-Test": "yes",
      Authorization: "Bearer secret",
    });
  });

  test.each([
    ["with cache no-store", "no-store", "no-cache"],
    ["without the cache option", undefined, undefined],
  ] as const)(
    "get %s sends that Cache-Control header",
    async (_name, cache, sent) => {
      const received: (string | undefined)[] = [];
      const address = await listen((request, response) => {
        received.push(request.headers["cache-control"]);
        response.end();
      });

      await get(address, { timeoutMilliseconds: LONG_TIMEOUT, cache });

      expect(received).toEqual([sent]);
    },
  );

  test("post with an undefined body sends no body and no Content-Type", async () => {
    const calls: RequestInit[] = [];
    vi.stubGlobal("fetch", (_address: string, init: RequestInit) => {
      calls.push(init);
      return Promise.resolve(new Response(""));
    });

    await post(ADDRESS, undefined, {
      timeoutMilliseconds: LONG_TIMEOUT,
      headers: { "X-Test": "yes" },
    });

    expect(calls[0].method).toBe("POST");
    expect(calls[0].headers).toEqual({ "X-Test": "yes" });
    expect(calls[0].body).toBeUndefined();
  });

  test("post sends a JSON body by default, with the bearer token", async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", (address: string, init: RequestInit) => {
      calls.push([address, init]);
      return Promise.resolve(new Response(""));
    });

    await post(
      ADDRESS,
      { a: [1, 2] },
      { timeoutMilliseconds: LONG_TIMEOUT, bearerToken: "secret" },
    );

    const [address, init] = calls[0];
    expect(address).toBe(ADDRESS);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: "Bearer secret",
      "Content-Type": "application/json",
    });
    expect(init.body).toBe('{"a":[1,2]}');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  test("post sends a form body when bodyType is form", async () => {
    const calls: RequestInit[] = [];
    vi.stubGlobal("fetch", (_address: string, init: RequestInit) => {
      calls.push(init);
      return Promise.resolve(new Response(""));
    });

    await post(
      ADDRESS,
      { code: "a b", grant_type: "authorization_code" },
      { timeoutMilliseconds: LONG_TIMEOUT, bodyType: "form" },
    );

    expect(calls[0].headers).toEqual({
      "Content-Type": "application/x-www-form-urlencoded",
    });
    const { body } = calls[0];
    expect(body).toBeInstanceOf(URLSearchParams);
    expect((body as URLSearchParams).toString()).toBe(
      "code=a+b&grant_type=authorization_code",
    );
  });

  test("holds the parsed value of a JSON body in json", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response('{"a":[1,2]}')));

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response.json).toEqual({ a: [1, 2] });
    expect(response.body).toBe('{"a":[1,2]}');
  });

  test("leaves json undefined for a body that is not JSON", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("<html></html>")),
    );

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response.json).toBeUndefined();
    expect(response.body).toBe("<html></html>");
  });

  test("holds null in json for a body of the text null", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("null")));

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response.json).toBeNull();
  });

  test("leaves json undefined for an empty body", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("")));

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response.json).toBeUndefined();
    expect(response.body).toBe("");
  });

  test("uses the global fetch, looked up at the call", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("stubbed")));

    const response = await get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response.body).toBe("stubbed");
  });

  test("throws what fetch throws, unchanged", async () => {
    const failure = new TypeError("fetch failed");
    vi.stubGlobal("fetch", () => Promise.reject(failure));

    await expect(
      get(ADDRESS, { timeoutMilliseconds: LONG_TIMEOUT }),
    ).rejects.toBe(failure);
  });

  test("throws when the time limit passes before the response", async () => {
    const address = await listen(() => undefined);

    await expect(
      get(address, { timeoutMilliseconds: SHORT_TIMEOUT }),
    ).rejects.toThrow();
  });

  test("throws when the time limit passes while the body is read", async () => {
    const address = await listen((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.write("the first part");
    });

    await expect(
      get(address, { timeoutMilliseconds: SHORT_TIMEOUT }),
    ).rejects.toThrow();
  });
});

const FOUND = 302;

async function textOf(body: AsyncIterable<Uint8Array>): Promise<string> {
  const pieces: Uint8Array[] = [];
  for await (const piece of body) {
    pieces.push(piece);
  }
  return Buffer.concat(pieces).toString("utf8");
}

describe("a redirect", () => {
  async function redirecting() {
    return listen((request, response) => {
      if (request.url === "/") {
        response.writeHead(FOUND, { Location: "/there" });
        response.end();
        return;
      }
      response.end("followed");
    });
  }

  test("is followed by get", async () => {
    const address = await redirecting();

    const response = await get(address, { timeoutMilliseconds: LONG_TIMEOUT });

    expect(response).toMatchObject({ status: 200, body: "followed" });
  });

  test("is answered as it is by a get that does not follow it", async () => {
    const address = await redirecting();

    const response = await get(address, {
      timeoutMilliseconds: LONG_TIMEOUT,
      redirect: "manual",
    });

    expect(response.status).toBe(FOUND);
    expect(response.headers.get("Location")).toBe("/there");
  });
});

describe("getStream", () => {
  test("gives a piece of the body before the answer has ended", async () => {
    let endAnswer: (() => void) | undefined;
    const address = await listen((_request, response) => {
      response.writeHead(200);
      response.write("the first part");
      endAnswer = () => response.end(", the last part");
    });

    const response = await getStream(address, {
      timeoutMilliseconds: LONG_TIMEOUT,
    });
    const pieces = response.body[Symbol.asyncIterator]();
    const first = await pieces.next();
    endAnswer?.();
    const rest = await textOf({ [Symbol.asyncIterator]: () => pieces });

    expect(response.status).toBe(200);
    expect(Buffer.from(first.value as Uint8Array).toString()).toBe(
      "the first part",
    );
    expect(rest).toBe(", the last part");
  });

  test("gives the status, the headers and an empty body for one with none", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(null, { status: 204, headers: { "X-Reason": "none" } }),
      ),
    );

    const response = await getStream(ADDRESS, {
      timeoutMilliseconds: LONG_TIMEOUT,
    });

    expect(response.status).toBe(204);
    expect(response.headers.get("X-Reason")).toBe("none");
    expect(await textOf(response.body)).toBe("");
  });

  test("throws when the time limit passes while the body is read", async () => {
    const address = await listen((_request, response) => {
      response.writeHead(200);
      response.write("the first part");
    });

    const response = await getStream(address, {
      timeoutMilliseconds: SHORT_TIMEOUT,
    });

    await expect(textOf(response.body)).rejects.toThrow();
  });
});
