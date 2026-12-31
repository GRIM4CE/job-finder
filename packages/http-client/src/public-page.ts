import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPublicAddress } from "./public-address.ts";
import { type HttpResponse, toHttpResponse } from "./send-request.ts";

// Every address a host name has.
export type ResolveHost = (hostname: string) => Promise<readonly string[]>;

type PageOptions = {
  // For the lookups, every redirect and the body together.
  readonly timeoutMilliseconds: number;
  // There for the tests.
  readonly resolveHost?: ResolveHost;
};

type Within = <Result>(work: Promise<Result>) => Promise<Result>;

const MOST_REDIRECTS = 5;
const BYTES_PER_MEGABYTE = 1_048_576;
const MOST_PAGE_MEGABYTES = 5;
const MOVED_PERMANENTLY = 301;
const FOUND = 302;
const SEE_OTHER = 303;
const TEMPORARY_REDIRECT = 307;
const PERMANENT_REDIRECT = 308;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([
  MOVED_PERMANENTLY,
  FOUND,
  SEE_OTHER,
  TEMPORARY_REDIRECT,
  PERMANENT_REDIRECT,
]);
const BRACKETS = /^\[|\]$/g;

const REFUSED_ADDRESS_REASON = "The address is not one the app may fetch.";
const TOO_MANY_REDIRECTS_REASON = "The page redirected more than five times.";
const TOO_LARGE_REASON = "The page is larger than 5 MB.";
const TOO_SLOW_REASON = "The page took too long to arrive.";

async function lookUpHost(hostname: string): Promise<readonly string[]> {
  const found = await lookup(hostname, { all: true });
  return found.map(({ address }) => address);
}

// A lookup cannot be told to stop, so each wait also ends with the signal.
function endingWith(signal: AbortSignal): Within {
  const ended = new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      reject(signal.reason as Error);
    });
  });
  ended.catch(() => undefined);
  return (work) => Promise.race([work, ended]);
}

// The host is looked up just before each request (record 0133).
async function assertAllowed(
  url: URL,
  resolveHost: ResolveHost,
  within: Within,
): Promise<void> {
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
    throw new Error(REFUSED_ADDRESS_REASON);
  }
  const host = url.hostname.replaceAll(BRACKETS, "");
  const addresses = isIP(host) === 0 ? await within(resolveHost(host)) : [host];
  if (addresses.length === 0 || !addresses.every(isPublicAddress)) {
    throw new Error(REFUSED_ADDRESS_REASON);
  }
}

// Counted as it arrives, after fetch has undone any compression.
async function readBody(response: Response, within: Within): Promise<string> {
  if (response.body === null) {
    return "";
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done: isDone, value } = await within(reader.read());
      if (isDone) {
        return new TextDecoder().decode(Buffer.concat(parts));
      }
      size += value.byteLength;
      if (size > MOST_PAGE_MEGABYTES * BYTES_PER_MEGABYTE) {
        throw new Error(TOO_LARGE_REASON);
      }
      parts.push(value);
    }
  } catch (error) {
    reader.cancel().catch(() => undefined);
    throw error;
  }
}

// Where a redirect leads, undefined for any other answer.
function redirectOf(response: Response, from: URL): URL | undefined {
  const location = response.headers.get("Location");
  if (!REDIRECT_STATUSES.has(response.status) || location === null) {
    return undefined;
  }
  if (!URL.canParse(location, from)) {
    throw new Error(REFUSED_ADDRESS_REASON);
  }
  return new URL(location, from);
}

async function followPage(
  address: string,
  resolveHost: ResolveHost,
  signal: AbortSignal,
): Promise<HttpResponse> {
  const within = endingWith(signal);
  let url = new URL(address);
  for (let redirects = 0; ; redirects += 1) {
    await assertAllowed(url, resolveHost, within);
    const response = await within(
      fetch(url.href, { method: "GET", redirect: "manual", signal }),
    );
    const next = redirectOf(response, url);
    if (next === undefined) {
      return toHttpResponse(response, await readBody(response, within));
    }
    response.body?.cancel().catch(() => undefined);
    if (redirects === MOST_REDIRECTS) {
      throw new Error(TOO_MANY_REDIRECTS_REASON);
    }
    url = next;
  }
}

// A GET of a page anyone may link to: https only, never an address inside a
// network, and no page over the limits. It throws for each of those.
export async function getPublicPage(
  address: string,
  { timeoutMilliseconds, resolveHost = lookUpHost }: PageOptions,
): Promise<HttpResponse> {
  const signal = AbortSignal.timeout(timeoutMilliseconds);
  try {
    return await followPage(address, resolveHost, signal);
  } catch (error) {
    throw signal.aborted ? new Error(TOO_SLOW_REASON) : error;
  }
}
