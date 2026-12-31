import { get } from "@job-finder/http-client/send-request";
import { isObject } from "@job-finder/utilities/type-checks";
import type { HackerNewsClient } from "./hacker-news-client.ts";

const API_ADDRESS = "https://hn.algolia.com/api/v1";
const THREADS_ADDRESS = `${API_ADDRESS}/search_by_date?tags=story,author_whoishiring`;
export const HACKER_NEWS_TIMEOUT_MILLISECONDS = 20_000;
const HTTP_OK = 200;

async function listAt(
  address: string,
  field: string,
  timeoutMilliseconds: number,
): Promise<readonly unknown[]> {
  const response = await get(address, { timeoutMilliseconds });
  const list = isObject(response.json) ? response.json[field] : undefined;
  if (response.status !== HTTP_OK || !Array.isArray(list)) {
    throw new Error(
      `Hacker News answered with status ${String(response.status)} and no list of ${field}.`,
    );
  }
  return list as unknown[];
}

// The time limit is there for the tests.
export function createRealHackerNewsClient(
  timeoutMilliseconds = HACKER_NEWS_TIMEOUT_MILLISECONDS,
): HackerNewsClient {
  return {
    searchThreads: () => listAt(THREADS_ADDRESS, "hits", timeoutMilliseconds),
    readPosts: (threadId) =>
      listAt(
        `${API_ADDRESS}/items/${encodeURIComponent(threadId)}`,
        "children",
        timeoutMilliseconds,
      ),
  };
}
