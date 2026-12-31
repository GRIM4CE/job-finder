import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, test, vi } from "vitest";
import { getPublicPage, type ResolveHost } from "../public-page.ts";

const ADDRESS = "https://jobs.example.com/1";
const PUBLIC = "8.8.8.8";
const PRIVATE = "10.0.0.1";
const TIMEOUT = 5000;
const SHORT_TIMEOUT = 50;
const HOP_MILLISECONDS = 80;
const HOPS_TIMEOUT = 200;
const LIMIT = 5 * 1024 * 1024;
const CHUNK = 1024 * 1024;
const REFUSED = "The address is not one the app may fetch.";
const TOO_MANY = "The page redirected more than five times.";
const TOO_LARGE = "The page is larger than 5 MB.";
const TOO_SLOW = "The page took too long to arrive.";

const realFetch = globalThis.fetch;
let server: Server | undefined;

afterEach(() => {
  vi.unstubAllGlobals();
  server?.close();
  server = undefined;
});

// Each host has one public address unless the table says otherwise.
function hosts(table: Record<string, readonly string[]> = {}) {
  return vi.fn<ResolveHost>((host) => Promise.resolve(table[host] ?? [PUBLIC]));
}

// Stubs fetch, and records what was asked for.
function site(answer: (address: string) => Response | Promise<Response>) {
  const fetched = vi.fn<
    (address: string, init?: RequestInit) => Promise<Response>
  >((address) => Promise.resolve(answer(address)));
  vi.stubGlobal("fetch", fetched);
  return {
    fetched,
    asked: () => fetched.mock.calls.map(([address]) => address),
  };
}

function redirectTo(location: string, status = 302): Response {
  return new Response(null, { status, headers: { Location: location } });
}

// The page at /1 redirects to /2, and so on, up to the last one.
function chainOf(redirects: number) {
  return site((address) => {
    const step = Number(new URL(address).pathname.slice(1));
    return step > redirects
      ? new Response("The end")
      : redirectTo(`/${String(step + 1)}`);
  });
}

function get(
  address: string,
  resolveHost: ResolveHost = hosts(),
  timeoutMilliseconds = TIMEOUT,
) {
  return getPublicPage(address, { timeoutMilliseconds, resolveHost });
}

// A body of this many chunks, or one with no end. It says when it is cancelled.
function bodyOf(chunks: readonly number[] | "endless") {
  const cancel = vi.fn();
  let next = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const size = chunks === "endless" ? CHUNK : chunks[next];
        next += 1;
        if (size === undefined) {
          controller.close();
          return;
        }
        controller.enqueue(new Uint8Array(size).fill("a".charCodeAt(0)));
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  return { stream, cancel };
}

// A server of this machine stands in for the site, so that fetch's own
// handling of redirects and compression is what is tested.
async function localSite(
  handle: Parameters<typeof createServer>[1],
): Promise<void> {
  server = createServer({}, handle);
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  vi.stubGlobal("fetch", (address: string, init: RequestInit) =>
    realFetch(
      `http://127.0.0.1:${String(port)}${new URL(address).pathname}`,
      init,
    ),
  );
}

describe("getPublicPage", () => {
  test("gives the status, headers and body of a public page", async () => {
    const { fetched } = site(
      () => new Response("<p>Hi</p>", { headers: { "X-Page": "one" } }),
    );
    const resolveHost = hosts();

    const response = await get(ADDRESS, resolveHost);

    expect(response).toMatchObject({
      status: 200,
      isSuccess: true,
      body: "<p>Hi</p>",
    });
    expect(response.headers.get("X-Page")).toBe("one");
    expect(resolveHost.mock.calls).toEqual([["jobs.example.com"]]);
    expect(fetched.mock.calls[0]?.[1]).toMatchObject({
      method: "GET",
      redirect: "manual",
    });
  });

  test.each([
    "http://jobs.example.com/1",
    "ftp://jobs.example.com/1",
    "https://someone:secret@jobs.example.com/1",
    "https://someone@jobs.example.com/1",
  ])("refuses %s without a request", async (address) => {
    const { asked } = site(() => new Response(""));

    await expect(get(address)).rejects.toThrow(REFUSED);

    expect(asked()).toEqual([]);
  });

  test.each([
    "https://127.0.0.1/",
    "https://2130706433/",
    "https://0x7f.1/",
    "https://0300.0250.0.1/",
    "https://[::1]/",
    "https://[::ffff:8.8.8.8]/",
    "https://[64:ff9b::192.168.0.1]/",
  ])(
    "refuses %s, a host that is itself an address, without a lookup",
    async (address) => {
      const { asked } = site(() => new Response(""));
      const resolveHost = hosts();

      await expect(get(address, resolveHost)).rejects.toThrow(REFUSED);

      expect(asked()).toEqual([]);
      expect(resolveHost).not.toHaveBeenCalled();
    },
  );

  test.each([
    `https://${PUBLIC}/`,
    "https://[2606:4700:4700::1111]/",
    "https://[64:ff9b::8.8.8.8]/",
  ])("fetches %s, a public address, without a lookup", async (address) => {
    site(() => new Response("ok"));
    const resolveHost = hosts();

    await expect(get(address, resolveHost)).resolves.toMatchObject({
      body: "ok",
    });
    expect(resolveHost).not.toHaveBeenCalled();
  });

  test.each([
    ["a private address", [PRIVATE]],
    ["a public and then a private one", [PUBLIC, PRIVATE]],
    ["a private and then a public one", ["::1", PUBLIC]],
    ["no address", []],
  ])("refuses a host that resolves to %s", async (_name, addresses) => {
    const { asked } = site(() => new Response(""));

    await expect(
      get(ADDRESS, hosts({ "jobs.example.com": addresses })),
    ).rejects.toThrow(REFUSED);

    expect(asked()).toEqual([]);
  });
});

describe("getPublicPage over redirects", () => {
  test.each([301, 302, 303, 307, 308])(
    "follows a %i, looking up each host",
    async (status) => {
      const { asked } = site((address) =>
        address === ADDRESS
          ? redirectTo("https://careers.example.com/2", status)
          : new Response("moved"),
      );
      const resolveHost = hosts();

      await expect(get(ADDRESS, resolveHost)).resolves.toMatchObject({
        body: "moved",
      });
      expect(asked()).toEqual([ADDRESS, "https://careers.example.com/2"]);
      expect(resolveHost.mock.calls).toEqual([
        ["jobs.example.com"],
        ["careers.example.com"],
      ]);
    },
  );

  test("gives a redirect with nowhere to go, and any other status, as it is", async () => {
    for (const [status, headers] of [
      [301, {}],
      [201, { Location: "/2" }],
    ] as const) {
      const { asked } = site(() => new Response(null, { status, headers }));

      await expect(get(ADDRESS)).resolves.toMatchObject({ status });
      expect(asked()).toEqual([ADDRESS]);
    }
  });

  test.each([
    ["a host with a private address", "https://inside.example.com/"],
    ["a private address", "https://192.168.0.1/"],
    ["http", "http://jobs.example.com/2"],
  ])(
    "refuses a redirect to %s and sends nothing there",
    async (_name, location) => {
      const { asked } = site(() => redirectTo(location));

      await expect(
        get(ADDRESS, hosts({ "inside.example.com": [PRIVATE] })),
      ).rejects.toThrow(REFUSED);

      expect(asked()).toEqual([ADDRESS]);
    },
  );

  test("follows five redirects", async () => {
    const { asked } = chainOf(5);

    await expect(get(ADDRESS)).resolves.toMatchObject({ body: "The end" });
    expect(asked()).toHaveLength(6);
  });

  test("refuses a sixth redirect and sends nothing where it leads", async () => {
    const { asked } = chainOf(6);

    await expect(get(ADDRESS)).rejects.toThrow(TOO_MANY);
    expect(asked()).toHaveLength(6);
    expect(asked()).not.toContain("https://jobs.example.com/7");
  });
});

describe("getPublicPage's limits", () => {
  test("gives a page of exactly 5 MB", async () => {
    site(() => new Response(bodyOf([LIMIT - 1, 1]).stream));

    const response = await get(ADDRESS);

    expect(response.body).toHaveLength(LIMIT);
  });

  test("gives up on a page one byte over", async () => {
    site(() => new Response(bodyOf([LIMIT, 1]).stream));

    await expect(get(ADDRESS)).rejects.toThrow(TOO_LARGE);
  });

  test("gives up on a page as soon as it passes the limit, and cancels it", async () => {
    const body = bodyOf("endless");
    site(() => new Response(body.stream));

    await expect(get(ADDRESS)).rejects.toThrow(TOO_LARGE);
    expect(body.cancel).toHaveBeenCalled();
  });

  test("counts a page after decompression", async () => {
    const compressed = gzipSync(Buffer.alloc(LIMIT + 1, "a"));
    await localSite((_request, response) => {
      response.writeHead(200, { "Content-Encoding": "gzip" });
      response.end(compressed);
    });

    expect(compressed.byteLength).toBeLessThan(CHUNK);
    await expect(get(ADDRESS)).rejects.toThrow(TOO_LARGE);
  });

  test("gives up on a body that does not arrive in time, and cancels it", async () => {
    const cancel = vi.fn();
    site(() => new Response(new ReadableStream({ cancel })));

    await expect(get(ADDRESS, hosts(), SHORT_TIMEOUT)).rejects.toThrow(
      TOO_SLOW,
    );
    expect(cancel).toHaveBeenCalled();
  });

  test("gives up on a site that does not answer in time", async () => {
    site(() => new Promise<Response>(() => undefined));

    await expect(get(ADDRESS, hosts(), SHORT_TIMEOUT)).rejects.toThrow(
      TOO_SLOW,
    );
  });

  test("gives up on a lookup that does not answer in time", async () => {
    const { asked } = site(() => new Response(""));

    await expect(
      get(ADDRESS, () => new Promise(() => undefined), SHORT_TIMEOUT),
    ).rejects.toThrow(TOO_SLOW);
    expect(asked()).toEqual([]);
  });

  test("counts all the redirects in the one limit", async () => {
    site(async (address) => {
      await new Promise((resolve) => setTimeout(resolve, HOP_MILLISECONDS));
      return address.endsWith("/4")
        ? new Response("The end")
        : redirectTo(`/${String(Number(address.slice(-1)) + 1)}`);
    });

    await expect(get(ADDRESS, hosts(), HOPS_TIMEOUT)).rejects.toThrow(TOO_SLOW);
  });
});
