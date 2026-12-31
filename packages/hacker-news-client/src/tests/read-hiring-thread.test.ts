import { describe, expect, test, vi } from "vitest";
import { findHiringPosts } from "../read-hiring-thread.ts";
import {
  answeredPost,
  hit,
  HITS,
  NOW,
  THREAD_ID,
} from "./hacker-news-answers.ts";

function clientWith(
  hits: readonly unknown[],
  posts: readonly unknown[] = [answeredPost(1)],
) {
  return {
    searchThreads: vi.fn(() => Promise.resolve(hits)),
    readPosts: vi.fn(() => Promise.resolve(posts)),
  };
}

async function postsOf(...posts: readonly unknown[]) {
  return findHiringPosts(clientWith(HITS, posts), NOW);
}

describe("the newest hiring thread", () => {
  const older = hit(
    "4000",
    "Ask HN: Who is hiring? (November 2026)",
    "2026-11-02T16:00:00.000Z",
  );

  test.each([
    ["the search gives newest first", [...HITS, older]],
    ["an older month comes first", [older, ...HITS]],
  ])(
    "is found among the three kinds of thread when %s",
    async (_what, hits) => {
      const client = clientWith(hits);

      await findHiringPosts(client, NOW);

      expect(client.readPosts).toHaveBeenCalledExactlyOnceWith(THREAD_ID);
    },
  );

  test("is known by its title in any letter case", async () => {
    const client = clientWith([
      older,
      hit("6000", "ASK HN: WHO IS HIRING? NOW", "2026-12-03T16:00:00.000Z"),
    ]);

    await findHiringPosts(client, NOW);

    expect(client.readPosts).toHaveBeenCalledExactlyOnceWith("6000");
  });

  test.each([
    ["only the other two kinds are listed", HITS.slice(1)],
    ["no thread is listed", []],
  ])("rejects when %s", async (_what, hits) => {
    const client = clientWith(hits);

    await expect(findHiringPosts(client, NOW)).rejects.toThrow(
      /no hiring thread/,
    );
    expect(client.readPosts).not.toHaveBeenCalled();
  });
});

describe("the posts of the thread", () => {
  test("gives each top-level post with its link, its time and its HTML as text", async () => {
    const posts = await postsOf(
      answeredPost(7001, {
        text: 'Larkspur Labs | Frontend Engineer<p>We use R&#x26;D tools. <a href="https:&#x2F;&#x2F;example.com">Apply</a>',
        created_at: "2026-12-09T12:00:00Z",
        children: [answeredPost(7002, { text: "Is this still open?" })],
      }),
    );

    expect(posts).toEqual([
      {
        id: "7001",
        url: "https://news.ycombinator.com/item?id=7001",
        text: "Larkspur Labs | Frontend Engineer\nWe use R&D tools. Apply",
        postedAt: "2026-12-09T12:00:00.000Z",
      },
    ]);
  });

  test.each([
    ["has no author", { author: null }],
    ["has no text", { text: null }],
    ["has no time", { created_at: null }],
    ["has no number", { id: "7001" }],
    ["was written over 7 days ago", { created_at: "2026-12-03T11:59:59.000Z" }],
  ])("passes over a post that %s", async (_what, fields) => {
    const posts = await postsOf(answeredPost(7001, fields), answeredPost(7003));

    expect(posts.map((post) => post.id)).toEqual(["7003"]);
  });

  test("keeps a post written 7 days ago", async () => {
    const posts = await postsOf(
      answeredPost(7001, { created_at: "2026-12-03T12:00:00.000Z" }),
    );

    expect(posts).toHaveLength(1);
  });
});
