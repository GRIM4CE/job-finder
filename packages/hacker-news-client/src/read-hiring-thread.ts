import { htmlToText } from "@job-finder/job-posting-client/html-to-text";
import { daysBefore } from "@job-finder/utilities/moments";
import { trimmedText } from "@job-finder/utilities/text-checks";
import { isObject } from "@job-finder/utilities/type-checks";
import type { HackerNewsClient } from "./hacker-news-client.ts";

// The other threads of the same account ask who wants a job or a freelancer.
const HIRING_TITLE_START = "ask hn: who is hiring?";
// A post written before this is left alone.
const OLDEST_POST_DAYS = 7;
const ITEM_ADDRESS = "https://news.ycombinator.com/item?id=";

export type HiringPost = {
  // Hacker News's own number for the post.
  readonly id: string;
  readonly url: string;
  // Plain text.
  readonly text: string;
  readonly postedAt: string;
};

export function oldestPostTime(now: Date): Date {
  return daysBefore(now, OLDEST_POST_DAYS);
}

function momentOf(value: unknown): Date | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const moment = new Date(value);
  return Number.isNaN(moment.getTime()) ? undefined : moment;
}

function threadOf(hit: unknown): { id: string; at: Date } | undefined {
  if (!isObject(hit)) {
    return undefined;
  }
  const id = trimmedText(hit.objectID);
  const title = trimmedText(hit.title)?.toLowerCase();
  const at = momentOf(hit.created_at);
  return id !== undefined &&
    at !== undefined &&
    title?.startsWith(HIRING_TITLE_START) === true
    ? { id, at }
    : undefined;
}

function newestHiringThreadId(hits: readonly unknown[]): string | undefined {
  const threads = hits.map(threadOf).filter((thread) => thread !== undefined);
  return threads
    .toSorted((one, other) => other.at.getTime() - one.at.getTime())
    .at(0)?.id;
}

// Undefined for a post that was removed, which has no author or no text.
function postOf(child: unknown): HiringPost | undefined {
  if (
    !isObject(child) ||
    typeof child.id !== "number" ||
    trimmedText(child.author) === undefined
  ) {
    return undefined;
  }
  const html = trimmedText(child.text);
  const postedAt = momentOf(child.created_at)?.toISOString();
  return html === undefined || postedAt === undefined
    ? undefined
    : {
        id: String(child.id),
        url: `${ITEM_ADDRESS}${String(child.id)}`,
        text: htmlToText(html),
        postedAt,
      };
}

// The posts of the newest hiring thread written in the last 7 days. Replies sit
// under a post and are not read. Rejects when there is no hiring thread.
export async function findHiringPosts(
  client: HackerNewsClient,
  now: Date,
): Promise<readonly HiringPost[]> {
  const threadId = newestHiringThreadId(await client.searchThreads());
  if (threadId === undefined) {
    throw new Error("Hacker News listed no hiring thread.");
  }
  const children = await client.readPosts(threadId);
  const oldest = oldestPostTime(now).toISOString();
  return children
    .map(postOf)
    .filter((post) => post !== undefined)
    .filter((post) => post.postedAt >= oldest);
}
